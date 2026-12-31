import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateDailyProductivityScore,
  computeHabitStreak,
  computeMessageDedupHash,
  computeOpportunityDedupHash,
  DEFAULT_TIMEZONE,
  detectDeadlineConflict,
  exportCalendarEventsToIcs,
  extractStructuredMessageData,
  generateHackathonChecklist,
  getUserDateKey,
  parseIcsCalendarEvents,
  resolveTimezone,
  runRuleBasedAutomationSuite,
  type RuleAutomationReport,
} from '@mytrack/business-logic';
import type {
  ActivityEvent,
  AutomationAlert,
  AutomationApproval,
  AutomationRule,
  AutomationRun,
  Budget,
  CalendarEvent,
  CareerAchievement,
  Certification,
  DashboardSnapshot,
  Examination,
  ExtractedOpportunity,
  Goal,
  Habit,
  HabitLog,
  Hackathon,
  HackathonAchievement,
  HackathonMember,
  HackathonRegistration,
  HackathonRound,
  HackathonSubmission,
  HealthLog,
  ImportedMessage,
  InboxCategory,
  IntegrationConnection,
  IntegrationProvider,
  IntegrationSyncLog,
  JobApplication,
  LearningResource,
  NutritionLog,
  Profile,
  Project,
  ProjectMember,
  ProjectMilestone,
  ProjectResource,
  ProjectTask,
  ProjectUpdate,
  Reminder,
  Routine,
  SavingsGoal,
  SleepLog,
  StudySession,
  Subject,
  Subscription,
  Task,
  Transaction,
  UserPreferences,
  WaterLog,
  Workout,
} from '@mytrack/types';
import {
  approvalDecisionSchema,
  budgetUpsertSchema,
  calendarEventCreateSchema,
  examinationCreateSchema,
  goalCreateSchema,
  habitCreateSchema,
  hackathonCreateSchema,
  hackathonUpdateSchema,
  healthEntrySchema,
  jobApplicationCreateSchema,
  messageIngestSchema,
  preferencesUpdateSchema,
  profileUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  reminderCreateSchema,
  sanitizeUntrustedText,
  studySessionCreateSchema,
  subjectCreateSchema,
  taskCreateSchema,
  taskUpdateSchema,
  transactionCreateSchema,
} from '@mytrack/validation';
import { z } from 'zod';
import { encryptSecret, hashPassword, verifyPassword } from './crypto';
import { executeGmailSyncWithAdapter, type GmailSyncResult, type StoredIntegrationSecretRow } from './gmail-sync';
import { getLocalDatabase } from './local-db';

const ALL_PROVIDERS: IntegrationProvider[] = ['gmail', 'unstop', 'whatsapp', 'google_calendar', 'github'];

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return (raw as T) ?? fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export class LocalSqliteRepository {
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    this.db = getLocalDatabase(dbPath);
  }

  private recordActivity(userId: string, module: string, eventType: string, title: string, description?: string | null, entityId?: string | null) {
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO activity_events (id, user_id, module, event_type, title, description, entity_id, occurred_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, module, eventType, title, description ?? null, entityId ?? null, now, now);
  }

  private recordAudit(userId: string, actor: string, action: string, resourceType: string, resourceId?: string | null, metadata: Record<string, unknown> = {}) {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, user_id, actor, action, resource_type, resource_id, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, actor, action, resourceType, resourceId ?? null, JSON.stringify(metadata), nowIso());
  }

  // ---------- AUTH & PROFILE ----------

  signUpLocal(input: { email: string; password: string; full_name: string; timezone?: string }): { user: { id: string; email: string }; profile: Profile } {
    const email = input.email.trim().toLowerCase();
    const existing = this.db.prepare(`SELECT id FROM local_users WHERE email = ?`).get(email) as { id: string } | undefined;
    if (existing) {
      throw new Error('An account with this email already exists.');
    }

    const userId = randomUUID();
    const now = nowIso();
    const tz = resolveTimezone(input.timezone);
    const pwHash = hashPassword(input.password);

    this.db
      .prepare(`INSERT INTO local_users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)`)
      .run(userId, email, pwHash, now);

    this.db
      .prepare(
        `INSERT INTO profiles (id, email, full_name, timezone, onboarding_completed, health_privacy_locked, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 1, ?, ?)`
      )
      .run(userId, email, input.full_name.trim(), tz, now, now);

    this.db
      .prepare(
        `INSERT INTO user_preferences (id, user_id, timezone, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(randomUUID(), userId, tz, now, now);

    this.ensureDefaultIntegrationsAndRules(userId);
    this.recordAudit(userId, 'user', 'auth.signup', 'profile', userId);

    const profile = this.getProfile(userId)!;
    return { user: { id: userId, email }, profile };
  }

  signInLocal(emailRaw: string, password: string): { user: { id: string; email: string }; profile: Profile } {
    const email = emailRaw.trim().toLowerCase();
    const row = this.db
      .prepare(`SELECT id, email, password_hash FROM local_users WHERE email = ?`)
      .get(email) as { id: string; email: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new Error('Invalid email or password.');
    }

    this.ensureDefaultIntegrationsAndRules(row.id);
    this.recordAudit(row.id, 'user', 'auth.signin', 'profile', row.id);
    const profile = this.getProfile(row.id)!;
    return { user: { id: row.id, email: row.email }, profile };
  }

  getProfile(userId: string): Profile | null {
    const row = this.db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      ...(row as unknown as Profile),
      onboarding_completed: Boolean(row.onboarding_completed),
      health_privacy_locked: Boolean(row.health_privacy_locked),
    };
  }

  updateProfile(userId: string, rawPatch: z.infer<typeof profileUpdateSchema>): Profile | null {
    const patch = profileUpdateSchema.parse(rawPatch);
    const current = this.getProfile(userId);
    if (!current) return null;

    const tz = patch.timezone ? resolveTimezone(patch.timezone) : current.timezone;
    const now = nowIso();
    this.db
      .prepare(
        `UPDATE profiles
         SET full_name = ?, bio = ?, role_title = ?, timezone = ?, onboarding_completed = ?, health_privacy_locked = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.full_name ?? current.full_name,
        patch.bio !== undefined ? patch.bio : current.bio,
        patch.role_title !== undefined ? patch.role_title : current.role_title,
        tz,
        patch.onboarding_completed !== undefined ? (patch.onboarding_completed ? 1 : 0) : current.onboarding_completed ? 1 : 0,
        patch.health_privacy_locked !== undefined ? (patch.health_privacy_locked ? 1 : 0) : current.health_privacy_locked ? 1 : 0,
        now,
        userId
      );

    if (patch.timezone) {
      this.db.prepare(`UPDATE user_preferences SET timezone = ?, updated_at = ? WHERE user_id = ?`).run(tz, now, userId);
    }
    this.recordAudit(userId, 'user', 'profile.update', 'profile', userId);
    return this.getProfile(userId);
  }

  getPreferences(userId: string): UserPreferences | null {
    const row = this.db.prepare(`SELECT * FROM user_preferences WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      ...(row as unknown as UserPreferences),
      dashboard_layout: parseJson<string[]>(row.dashboard_layout, []),
      rule_auto_extract: Boolean(row.rule_auto_extract),
      require_approval_for_mutations: Boolean(row.require_approval_for_mutations),
    };
  }

  updatePreferences(userId: string, rawPatch: z.infer<typeof preferencesUpdateSchema>): UserPreferences | null {
    const patch = preferencesUpdateSchema.parse(rawPatch);
    const current = this.getPreferences(userId);
    if (!current) return null;
    const now = nowIso();
    const tz = patch.timezone ? resolveTimezone(patch.timezone) : current.timezone;

    this.db
      .prepare(
        `UPDATE user_preferences
         SET timezone = ?, currency = ?, daily_focus_target_minutes = ?, daily_water_target_ml = ?, daily_sleep_target_hours = ?,
             morning_briefing_time = ?, evening_summary_time = ?, rule_auto_extract = ?, require_approval_for_mutations = ?, updated_at = ?
         WHERE user_id = ?`
      )
      .run(
        tz,
        patch.currency ?? current.currency,
        patch.daily_focus_target_minutes ?? current.daily_focus_target_minutes,
        patch.daily_water_target_ml ?? current.daily_water_target_ml,
        patch.daily_sleep_target_hours ?? current.daily_sleep_target_hours,
        patch.morning_briefing_time ?? current.morning_briefing_time,
        patch.evening_summary_time ?? current.evening_summary_time,
        patch.rule_auto_extract !== undefined ? (patch.rule_auto_extract ? 1 : 0) : current.rule_auto_extract ? 1 : 0,
        patch.require_approval_for_mutations !== undefined ? (patch.require_approval_for_mutations ? 1 : 0) : current.require_approval_for_mutations ? 1 : 0,
        now,
        userId
      );

    if (patch.timezone) {
      this.db.prepare(`UPDATE profiles SET timezone = ?, updated_at = ? WHERE id = ?`).run(tz, now, userId);
    }
    return this.getPreferences(userId);
  }

  private ensureDefaultIntegrationsAndRules(userId: string) {
    const now = nowIso();
    for (const provider of ALL_PROVIDERS) {
      const exists = this.db
        .prepare(`SELECT id FROM integration_connections WHERE user_id = ? AND provider = ? AND sub_mode = 'standard'`)
        .get(userId, provider);
      if (!exists) {
        this.db
          .prepare(
            `INSERT INTO integration_connections (id, user_id, provider, sub_mode, status, scopes, config, created_at, updated_at)
             VALUES (?, ?, ?, 'standard', 'not_connected', '[]', '{}', ?, ?)`
          )
          .run(randomUUID(), userId, provider, now, now);
      }
    }
    const rulesCount = (this.db.prepare(`SELECT COUNT(*) as c FROM automation_rules WHERE user_id = ?`).get(userId) as { c: number }).c;
    if (rulesCount === 0) {
      const defaults = [
        ['Hackathon confirmation detector', 'gmail', 'suggest_hackathon', 'Detect registration confirmations & deadlines from email and propose updates.'],
        ['Unstop opportunity tracker', 'unstop', 'suggest_hackathon', 'Extract competitions, challenges, and internships into the Approval Inbox.'],
        ['WhatsApp share-to-task', 'whatsapp', 'create_task', 'Classify shared WhatsApp messages and propose tasks or deadlines for approval.'],
        ['GitHub commit activity sync', 'github', 'suggest_project_update', 'Log authorized repository commits and releases onto linked projects.'],
        ['Daily morning briefing', 'daily_schedule', 'generate_briefing', 'Summarize today’s schedule, overdue tasks, and urgent deadlines.'],
      ] as const;
      for (const [name, trigger_source, action_type, description] of defaults) {
        this.db
          .prepare(
            `INSERT INTO automation_rules (id, user_id, name, description, trigger_source, action_type, requires_approval, is_enabled, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
          )
          .run(randomUUID(), userId, name, description, trigger_source, action_type, now, now);
      }
    }
  }

  // ---------- TASKS & PLANNER ----------

  listTasks(userId: string): Task[] {
    const rows = this.db.prepare(`SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ ...(r as unknown as Task), is_recurring: Boolean(r.is_recurring) }));
  }

  createTask(userId: string, raw: z.infer<typeof taskCreateSchema>): Task {
    const input = taskCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    const completedAt = input.status === 'completed' ? now : null;
    this.db
      .prepare(
        `INSERT INTO tasks (id, user_id, title, description, priority, status, category, due_at, reminder_at, is_recurring, recurrence_rule,
          time_block_start, time_block_end, estimated_minutes, progress_percentage, depends_on_task_id, project_id, hackathon_id,
          source_provider, source_reference, completed_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.title,
        input.description ?? null,
        input.priority,
        input.status,
        input.category,
        input.due_at ?? null,
        input.reminder_at ?? null,
        input.is_recurring ? 1 : 0,
        input.recurrence_rule ?? null,
        input.time_block_start ?? null,
        input.time_block_end ?? null,
        input.estimated_minutes ?? null,
        input.status === 'completed' ? 100 : input.progress_percentage,
        input.depends_on_task_id ?? null,
        input.project_id ?? null,
        input.hackathon_id ?? null,
        input.source_provider ?? 'manual',
        input.source_reference ?? null,
        completedAt,
        now,
        now
      );
    this.recordActivity(userId, 'planner', 'task.created', `Task added: ${input.title}`, null, id);
    return this.getTaskById(userId, id)!;
  }

  getTaskById(userId: string, taskId: string): Task | null {
    const r = this.db.prepare(`SELECT * FROM tasks WHERE id = ? AND user_id = ?`).get(taskId, userId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return { ...(r as unknown as Task), is_recurring: Boolean(r.is_recurring) };
  }

  updateTask(userId: string, taskId: string, rawPatch: z.infer<typeof taskUpdateSchema>): Task | null {
    const patch = taskUpdateSchema.parse(rawPatch);
    const cur = this.getTaskById(userId, taskId);
    if (!cur) return null;

    const nextStatus = patch.status ?? cur.status;
    const completedAt =
      nextStatus === 'completed'
        ? cur.completed_at || nowIso()
        : patch.status !== undefined
          ? null
          : cur.completed_at;
    const nextProgress =
      patch.progress_percentage !== undefined
        ? patch.progress_percentage
        : nextStatus === 'completed'
          ? 100
          : cur.progress_percentage;

    this.db
      .prepare(
        `UPDATE tasks SET title = ?, description = ?, priority = ?, status = ?, category = ?, due_at = ?, reminder_at = ?,
          is_recurring = ?, recurrence_rule = ?, time_block_start = ?, time_block_end = ?, estimated_minutes = ?,
          progress_percentage = ?, depends_on_task_id = ?, project_id = ?, hackathon_id = ?, completed_at = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        patch.title ?? cur.title,
        patch.description !== undefined ? patch.description : cur.description,
        patch.priority ?? cur.priority,
        nextStatus,
        patch.category ?? cur.category,
        patch.due_at !== undefined ? patch.due_at : cur.due_at,
        patch.reminder_at !== undefined ? patch.reminder_at : cur.reminder_at,
        patch.is_recurring !== undefined ? (patch.is_recurring ? 1 : 0) : cur.is_recurring ? 1 : 0,
        patch.recurrence_rule !== undefined ? patch.recurrence_rule : cur.recurrence_rule,
        patch.time_block_start !== undefined ? patch.time_block_start : cur.time_block_start,
        patch.time_block_end !== undefined ? patch.time_block_end : cur.time_block_end,
        patch.estimated_minutes !== undefined ? patch.estimated_minutes : cur.estimated_minutes,
        nextProgress,
        patch.depends_on_task_id !== undefined ? patch.depends_on_task_id : cur.depends_on_task_id,
        patch.project_id !== undefined ? patch.project_id : cur.project_id,
        patch.hackathon_id !== undefined ? patch.hackathon_id : cur.hackathon_id,
        completedAt,
        nowIso(),
        taskId,
        userId
      );

    if (patch.status === 'completed' && cur.status !== 'completed') {
      this.recordActivity(userId, 'planner', 'task.completed', `Completed: ${patch.title ?? cur.title}`, null, taskId);
    }
    return this.getTaskById(userId, taskId);
  }

  deleteTask(userId: string, taskId: string): boolean {
    const res = this.db.prepare(`DELETE FROM tasks WHERE id = ? AND user_id = ?`).run(taskId, userId);
    return res.changes > 0;
  }

  listRoutines(userId: string): Routine[] {
    const routines = this.db.prepare(`SELECT * FROM routines WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as Array<Record<string, unknown>>;
    return routines.map((r) => {
      const items = this.db
        .prepare(`SELECT * FROM routine_items WHERE routine_id = ? AND user_id = ? ORDER BY sort_order ASC`)
        .all(String(r.id), userId) as unknown as Routine['items'];
      return {
        ...(r as unknown as Routine),
        days_of_week: parseJson<number[]>(r.days_of_week, [1, 2, 3, 4, 5]),
        is_active: Boolean(r.is_active),
        items,
      };
    });
  }

  createRoutine(userId: string, input: { title: string; time_of_day?: 'morning' | 'afternoon' | 'evening' | 'custom'; items?: Array<{ title: string; duration_minutes: number }> }): Routine {
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(`INSERT INTO routines (id, user_id, title, time_of_day, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, userId, input.title.trim(), input.time_of_day || 'morning', now, now);

    (input.items || []).forEach((item, idx) => {
      this.db
        .prepare(`INSERT INTO routine_items (id, user_id, routine_id, title, duration_minutes, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), userId, id, item.title.trim(), item.duration_minutes || 15, idx, now, now);
    });
    return this.listRoutines(userId).find((r) => r.id === id)!;
  }

  deleteRoutine(userId: string, routineId: string): boolean {
    this.db.prepare(`DELETE FROM routine_items WHERE routine_id = ? AND user_id = ?`).run(routineId, userId);
    const res = this.db.prepare(`DELETE FROM routines WHERE id = ? AND user_id = ?`).run(routineId, userId);
    return res.changes > 0;
  }

  listCalendarEvents(userId: string): CalendarEvent[] {
    const rows = this.db.prepare(`SELECT * FROM calendar_events WHERE user_id = ? ORDER BY start_at ASC`).all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ ...(r as unknown as CalendarEvent), all_day: Boolean(r.all_day) }));
  }

  createCalendarEvent(userId: string, raw: z.infer<typeof calendarEventCreateSchema> & { provider?: CalendarEvent['provider']; source_url?: string | null }): CalendarEvent {
    const input = calendarEventCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO calendar_events (id, user_id, title, description, category, start_at, end_at, all_day, location, provider, source_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.title,
        input.description ?? null,
        input.category,
        input.start_at,
        input.end_at,
        input.all_day ? 1 : 0,
        input.location ?? null,
        raw.provider || 'manual',
        raw.source_url ?? null,
        now,
        now
      );
    this.recordActivity(userId, 'planner', 'calendar.created', `Scheduled: ${input.title}`, null, id);
    return this.listCalendarEvents(userId).find((e) => e.id === id)!;
  }

  deleteCalendarEvent(userId: string, eventId: string): boolean {
    return this.db.prepare(`DELETE FROM calendar_events WHERE id = ? AND user_id = ?`).run(eventId, userId).changes > 0;
  }

  listReminders(userId: string): Reminder[] {
    return this.db.prepare(`SELECT * FROM reminders WHERE user_id = ? ORDER BY remind_at ASC`).all(userId) as unknown as Reminder[];
  }

  createReminder(userId: string, raw: z.infer<typeof reminderCreateSchema>): Reminder {
    const input = reminderCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO reminders (id, user_id, title, message, remind_at, status, channel, entity_type, entity_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?)`
      )
      .run(id, userId, input.title, input.message ?? null, input.remind_at, input.channel, input.entity_type ?? null, input.entity_id ?? null, now, now);
    return this.listReminders(userId).find((r) => r.id === id)!;
  }

  updateReminderStatus(userId: string, reminderId: string, status: Reminder['status']): boolean {
    return (
      this.db
        .prepare(`UPDATE reminders SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
        .run(status, nowIso(), reminderId, userId).changes > 0
    );
  }

  // ---------- HACKATHONS ----------

  listHackathons(userId: string): Hackathon[] {
    return this.db.prepare(`SELECT * FROM hackathons WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as unknown as Hackathon[];
  }

  getHackathonById(userId: string, hackathonId: string): Hackathon | null {
    const r = this.db.prepare(`SELECT * FROM hackathons WHERE id = ? AND user_id = ?`).get(hackathonId, userId);
    return (r as unknown as Hackathon) || null;
  }

  getHackathonDetail(userId: string, hackathonId: string): {
    hackathon: Hackathon;
    registration: HackathonRegistration | null;
    members: HackathonMember[];
    rounds: HackathonRound[];
    submissions: HackathonSubmission[];
    achievements: HackathonAchievement[];
  } | null {
    const hackathon = this.getHackathonById(userId, hackathonId);
    if (!hackathon) return null;
    const registration = (this.db
      .prepare(`SELECT * FROM hackathon_registrations WHERE hackathon_id = ? AND user_id = ?`)
      .get(hackathonId, userId) as unknown as HackathonRegistration) || null;
    const members = (this.db
      .prepare(`SELECT * FROM hackathon_members WHERE hackathon_id = ? AND user_id = ? ORDER BY is_leader DESC, created_at ASC`)
      .all(hackathonId, userId) as Array<Record<string, unknown>>).map((m) => ({
        ...(m as unknown as HackathonMember),
        is_leader: Boolean(m.is_leader),
      }));
    const rounds = (this.db
      .prepare(`SELECT * FROM hackathon_rounds WHERE hackathon_id = ? AND user_id = ? ORDER BY round_number ASC`)
      .all(hackathonId, userId) as Array<Record<string, unknown>>).map((r) => ({
        ...(r as unknown as HackathonRound),
        checklist: parseJson(r.checklist, []),
      }));
    const submissions = (this.db
      .prepare(`SELECT * FROM hackathon_submissions WHERE hackathon_id = ? AND user_id = ? ORDER BY created_at DESC`)
      .all(hackathonId, userId) as Array<Record<string, unknown>>).map((s) => ({
        ...(s as unknown as HackathonSubmission),
        checklist_completed: Boolean(s.checklist_completed),
      }));
    const achievements = this.db
      .prepare(`SELECT * FROM hackathon_achievements WHERE hackathon_id = ? AND user_id = ? ORDER BY created_at DESC`)
      .all(hackathonId, userId) as unknown as HackathonAchievement[];

    return { hackathon, registration, members, rounds, submissions, achievements };
  }

  createHackathon(userId: string, raw: z.infer<typeof hackathonCreateSchema>): Hackathon {
    const input = hackathonCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO hackathons (id, user_id, name, organizer, platform_source, source_reference, registration_date, submission_deadline,
          presentation_date, current_round, status, problem_statement, project_title, team_name, event_url, result_status, notes, pitch_notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.name,
        input.organizer,
        input.platform_source,
        input.source_reference ?? null,
        input.registration_date ?? null,
        input.submission_deadline ?? null,
        input.presentation_date ?? null,
        input.current_round ?? 'Round 1',
        input.status,
        input.problem_statement ?? null,
        input.project_title ?? null,
        input.team_name ?? null,
        input.event_url ?? null,
        input.result_status ?? null,
        input.notes ?? null,
        input.pitch_notes ?? null,
        now,
        now
      );

    // Bootstrap Round 1 with generated checklist
    const checklist = generateHackathonChecklist({
      name: input.name,
      current_round: input.current_round ?? 'Round 1',
      problem_statement: input.problem_statement ?? null,
    });
    this.db
      .prepare(
        `INSERT INTO hackathon_rounds (id, user_id, hackathon_id, round_number, title, requirements, deadline, status, checklist, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, 'Initial ideation & prototype submission', ?, 'in_progress', ?, ?, ?)`
      )
      .run(randomUUID(), userId, id, input.current_round || 'Round 1', input.submission_deadline ?? null, JSON.stringify(checklist), now, now);

    this.recordActivity(userId, 'hackathons', 'hackathon.created', `Tracking hackathon: ${input.name}`, input.organizer, id);
    return this.getHackathonById(userId, id)!;
  }

  updateHackathon(userId: string, hackathonId: string, rawPatch: z.infer<typeof hackathonUpdateSchema>): Hackathon | null {
    const patch = hackathonUpdateSchema.parse(rawPatch);
    const cur = this.getHackathonById(userId, hackathonId);
    if (!cur) return null;
    this.db
      .prepare(
        `UPDATE hackathons SET name = ?, organizer = ?, platform_source = ?, registration_date = ?, submission_deadline = ?,
          presentation_date = ?, current_round = ?, status = ?, problem_statement = ?, project_title = ?, team_name = ?,
          event_url = ?, result_status = ?, notes = ?, pitch_notes = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        patch.name ?? cur.name,
        patch.organizer ?? cur.organizer,
        patch.platform_source ?? cur.platform_source,
        patch.registration_date !== undefined ? patch.registration_date : cur.registration_date,
        patch.submission_deadline !== undefined ? patch.submission_deadline : cur.submission_deadline,
        patch.presentation_date !== undefined ? patch.presentation_date : cur.presentation_date,
        patch.current_round !== undefined ? patch.current_round : cur.current_round,
        patch.status ?? cur.status,
        patch.problem_statement !== undefined ? patch.problem_statement : cur.problem_statement,
        patch.project_title !== undefined ? patch.project_title : cur.project_title,
        patch.team_name !== undefined ? patch.team_name : cur.team_name,
        patch.event_url !== undefined ? patch.event_url : cur.event_url,
        patch.result_status !== undefined ? patch.result_status : cur.result_status,
        patch.notes !== undefined ? patch.notes : cur.notes,
        patch.pitch_notes !== undefined ? patch.pitch_notes : cur.pitch_notes,
        nowIso(),
        hackathonId,
        userId
      );
    return this.getHackathonById(userId, hackathonId);
  }

  deleteHackathon(userId: string, hackathonId: string): boolean {
    for (const tbl of ['hackathon_registrations', 'hackathon_members', 'hackathon_rounds', 'hackathon_submissions', 'hackathon_achievements']) {
      this.db.prepare(`DELETE FROM ${tbl} WHERE hackathon_id = ? AND user_id = ?`).run(hackathonId, userId);
    }
    return this.db.prepare(`DELETE FROM hackathons WHERE id = ? AND user_id = ?`).run(hackathonId, userId).changes > 0;
  }

  addHackathonMember(userId: string, hackathonId: string, input: { member_name: string; member_email?: string | null; role?: string; is_leader?: boolean }) {
    if (!this.getHackathonById(userId, hackathonId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO hackathon_members (id, user_id, hackathon_id, member_name, member_email, role, is_leader, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, hackathonId, input.member_name.trim(), input.member_email ?? null, input.role || 'Member', input.is_leader ? 1 : 0, now, now);
    return id;
  }

  toggleHackathonChecklistItem(userId: string, hackathonId: string, roundId: string, itemId: string): HackathonRound | null {
    const row = this.db
      .prepare(`SELECT * FROM hackathon_rounds WHERE id = ? AND hackathon_id = ? AND user_id = ?`)
      .get(roundId, hackathonId, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const list = parseJson<Array<{ id: string; label: string; done: boolean }>>(row.checklist, []);
    const updated = list.map((it) => (it.id === itemId ? { ...it, done: !it.done } : it));
    this.db
      .prepare(`UPDATE hackathon_rounds SET checklist = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(JSON.stringify(updated), nowIso(), roundId, userId);
    return { ...(row as unknown as HackathonRound), checklist: updated };
  }

  addHackathonSubmission(userId: string, hackathonId: string, input: { title: string; repo_url?: string | null; demo_url?: string | null; deck_url?: string | null; notes?: string | null }) {
    if (!this.getHackathonById(userId, hackathonId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO hackathon_submissions (id, user_id, hackathon_id, title, repo_url, demo_url, deck_url, submitted_at, checklist_completed, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
      .run(id, userId, hackathonId, input.title, input.repo_url ?? null, input.demo_url ?? null, input.deck_url ?? null, now, input.notes ?? null, now, now);
    return id;
  }

  // ---------- PROJECTS ----------

  listProjects(userId: string): Project[] {
    const rows = this.db.prepare(`SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC`).all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ ...(r as unknown as Project), tech_stack: parseJson<string[]>(r.tech_stack, []) }));
  }

  getProjectById(userId: string, projectId: string): Project | null {
    const r = this.db.prepare(`SELECT * FROM projects WHERE id = ? AND user_id = ?`).get(projectId, userId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return { ...(r as unknown as Project), tech_stack: parseJson<string[]>(r.tech_stack, []) };
  }

  getProjectDetail(userId: string, projectId: string): {
    project: Project;
    members: ProjectMember[];
    milestones: ProjectMilestone[];
    tasks: ProjectTask[];
    resources: ProjectResource[];
    updates: ProjectUpdate[];
  } | null {
    const project = this.getProjectById(userId, projectId);
    if (!project) return null;
    const members = this.db.prepare(`SELECT * FROM project_members WHERE project_id = ? AND user_id = ?`).all(projectId, userId) as unknown as ProjectMember[];
    const milestones = (this.db.prepare(`SELECT * FROM project_milestones WHERE project_id = ? AND user_id = ? ORDER BY sort_order ASC`).all(projectId, userId) as Array<Record<string, unknown>>).map((m) => ({
      ...(m as unknown as ProjectMilestone),
      is_completed: Boolean(m.is_completed),
    }));
    const tasks = this.db.prepare(`SELECT * FROM project_tasks WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC`).all(projectId, userId) as unknown as ProjectTask[];
    const resources = this.db.prepare(`SELECT * FROM project_resources WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC`).all(projectId, userId) as unknown as ProjectResource[];
    const updates = this.db.prepare(`SELECT * FROM project_updates WHERE project_id = ? AND user_id = ? ORDER BY occurred_at DESC`).all(projectId, userId) as unknown as ProjectUpdate[];
    return { project, members, milestones, tasks, resources, updates };
  }

  createProject(userId: string, raw: z.infer<typeof projectCreateSchema>): Project {
    const input = projectCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO projects (id, user_id, name, description, category, status, objectives, tech_stack, progress_percentage,
          github_repo_url, live_url, documentation_md, target_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.name,
        input.description ?? null,
        input.category,
        input.status,
        input.objectives ?? null,
        JSON.stringify(input.tech_stack),
        input.progress_percentage,
        input.github_repo_url ?? null,
        input.live_url ?? null,
        input.documentation_md ?? null,
        input.target_date ?? null,
        now,
        now
      );
    this.recordActivity(userId, 'projects', 'project.created', `Created project: ${input.name}`, input.category, id);
    return this.getProjectById(userId, id)!;
  }

  updateProject(userId: string, projectId: string, rawPatch: z.infer<typeof projectUpdateSchema>): Project | null {
    const patch = projectUpdateSchema.parse(rawPatch);
    const cur = this.getProjectById(userId, projectId);
    if (!cur) return null;
    this.db
      .prepare(
        `UPDATE projects SET name = ?, description = ?, category = ?, status = ?, objectives = ?, tech_stack = ?,
          progress_percentage = ?, github_repo_url = ?, live_url = ?, documentation_md = ?, target_date = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        patch.name ?? cur.name,
        patch.description !== undefined ? patch.description : cur.description,
        patch.category ?? cur.category,
        patch.status ?? cur.status,
        patch.objectives !== undefined ? patch.objectives : cur.objectives,
        patch.tech_stack !== undefined ? JSON.stringify(patch.tech_stack) : JSON.stringify(cur.tech_stack),
        patch.progress_percentage ?? cur.progress_percentage,
        patch.github_repo_url !== undefined ? patch.github_repo_url : cur.github_repo_url,
        patch.live_url !== undefined ? patch.live_url : cur.live_url,
        patch.documentation_md !== undefined ? patch.documentation_md : cur.documentation_md,
        patch.target_date !== undefined ? patch.target_date : cur.target_date,
        nowIso(),
        projectId,
        userId
      );
    return this.getProjectById(userId, projectId);
  }

  deleteProject(userId: string, projectId: string): boolean {
    for (const tbl of ['project_members', 'project_milestones', 'project_tasks', 'project_resources', 'project_updates']) {
      this.db.prepare(`DELETE FROM ${tbl} WHERE project_id = ? AND user_id = ?`).run(projectId, userId);
    }
    return this.db.prepare(`DELETE FROM projects WHERE id = ? AND user_id = ?`).run(projectId, userId).changes > 0;
  }

  private recomputeProjectProgress(userId: string, projectId: string) {
    const tasks = this.db.prepare(`SELECT status FROM project_tasks WHERE project_id = ? AND user_id = ?`).all(projectId, userId) as Array<{ status: string }>;
    const milestones = this.db.prepare(`SELECT is_completed FROM project_milestones WHERE project_id = ? AND user_id = ?`).all(projectId, userId) as Array<{ is_completed: number }>;
    const total = tasks.length + milestones.length;
    if (total === 0) return;
    const done = tasks.filter((t) => t.status === 'done').length + milestones.filter((m) => Boolean(m.is_completed)).length;
    const pct = Math.round((done / total) * 100);
    this.db.prepare(`UPDATE projects SET progress_percentage = ?, updated_at = ? WHERE id = ? AND user_id = ?`).run(pct, nowIso(), projectId, userId);
  }

  addProjectTask(userId: string, projectId: string, input: { title: string; assignee_name?: string | null; priority?: ProjectTask['priority']; due_date?: string | null }) {
    if (!this.getProjectById(userId, projectId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO project_tasks (id, user_id, project_id, title, assignee_name, priority, status, due_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?)`
      )
      .run(id, userId, projectId, input.title.trim(), input.assignee_name ?? null, input.priority || 'medium', input.due_date ?? null, now, now);
    this.recomputeProjectProgress(userId, projectId);
    return id;
  }

  updateProjectTaskStatus(userId: string, projectId: string, taskId: string, status: ProjectTask['status']): boolean {
    const ch = this.db
      .prepare(`UPDATE project_tasks SET status = ?, updated_at = ? WHERE id = ? AND project_id = ? AND user_id = ?`)
      .run(status, nowIso(), taskId, projectId, userId).changes;
    if (ch > 0) this.recomputeProjectProgress(userId, projectId);
    return ch > 0;
  }

  addProjectMilestone(userId: string, projectId: string, input: { title: string; due_date?: string | null }) {
    if (!this.getProjectById(userId, projectId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO project_milestones (id, user_id, project_id, title, due_date, is_completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(id, userId, projectId, input.title.trim(), input.due_date ?? null, now, now);
    this.recomputeProjectProgress(userId, projectId);
    return id;
  }

  toggleProjectMilestone(userId: string, projectId: string, milestoneId: string): boolean {
    const row = this.db.prepare(`SELECT is_completed FROM project_milestones WHERE id = ? AND project_id = ? AND user_id = ?`).get(milestoneId, projectId, userId) as { is_completed: number } | undefined;
    if (!row) return false;
    const next = row.is_completed ? 0 : 1;
    this.db
      .prepare(`UPDATE project_milestones SET is_completed = ?, completed_at = ?, updated_at = ? WHERE id = ? AND project_id = ? AND user_id = ?`)
      .run(next, next ? nowIso() : null, nowIso(), milestoneId, projectId, userId);
    this.recomputeProjectProgress(userId, projectId);
    return true;
  }

  addProjectResource(userId: string, projectId: string, input: { title: string; resource_type?: ProjectResource['resource_type']; url?: string | null; notes?: string | null }) {
    if (!this.getProjectById(userId, projectId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO project_resources (id, user_id, project_id, title, resource_type, url, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, projectId, input.title.trim(), input.resource_type || 'link', input.url ?? null, input.notes ?? null, now, now);
    return id;
  }

  addProjectUpdate(userId: string, projectId: string, input: { title: string; details?: string | null; source?: ProjectUpdate['source'] }) {
    if (!this.getProjectById(userId, projectId)) return null;
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO project_updates (id, user_id, project_id, source, title, details, occurred_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, projectId, input.source || 'manual', input.title.trim(), input.details ?? null, now, now);
    return id;
  }

  // ---------- HEALTH & FITNESS ----------

  getHealthOverview(userId: string) {
    const profile = this.getProfile(userId);
    const healthLogs = this.db.prepare(`SELECT * FROM health_logs WHERE user_id = ? ORDER BY logged_date DESC LIMIT 30`).all(userId) as unknown as HealthLog[];
    const nutritionLogs = this.db.prepare(`SELECT * FROM nutrition_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 40`).all(userId) as unknown as NutritionLog[];
    const waterLogs = this.db.prepare(`SELECT * FROM water_logs WHERE user_id = ? ORDER BY logged_at DESC LIMIT 40`).all(userId) as unknown as WaterLog[];
    const workouts = (this.db.prepare(`SELECT * FROM workouts WHERE user_id = ? ORDER BY performed_at DESC LIMIT 30`).all(userId) as Array<Record<string, unknown>>).map((w) => ({
      ...(w as unknown as Workout),
      exercises: parseJson(w.exercises, []),
    }));
    const sleepLogs = this.db.prepare(`SELECT * FROM sleep_logs WHERE user_id = ? ORDER BY sleep_end DESC LIMIT 30`).all(userId) as unknown as SleepLog[];
    return {
      isPrivacyLocked: profile?.health_privacy_locked ?? true,
      healthLogs,
      nutritionLogs,
      waterLogs,
      workouts,
      sleepLogs,
    };
  }

  createHealthEntry(userId: string, raw: z.infer<typeof healthEntrySchema>) {
    const input = healthEntrySchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();

    if (input.kind === 'biometrics') {
      this.db
        .prepare(
          `INSERT INTO health_logs (id, user_id, logged_date, weight_kg, resting_hr, mood_score, energy_score, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, userId, input.logged_date, input.weight_kg ?? null, input.resting_hr ?? null, input.mood_score ?? null, input.energy_score ?? null, input.notes ?? null, now, now);
    } else if (input.kind === 'workout') {
      this.db
        .prepare(
          `INSERT INTO workouts (id, user_id, title, workout_type, duration_minutes, calories_burned, intensity, performed_at, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, userId, input.title, input.workout_type, input.duration_minutes, input.calories_burned ?? null, input.intensity, input.performed_at || now, input.notes ?? null, now);
      this.recordActivity(userId, 'health', 'workout.logged', `Workout: ${input.title} (${input.duration_minutes} min)`, null, id);
    } else if (input.kind === 'nutrition') {
      this.db
        .prepare(
          `INSERT INTO nutrition_logs (id, user_id, meal_type, food_name, calories, protein_g, carbs_g, fat_g, logged_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, userId, input.meal_type, input.food_name, input.calories, input.protein_g, input.carbs_g, input.fat_g, input.logged_at || now, now);
    } else if (input.kind === 'water') {
      this.db
        .prepare(`INSERT INTO water_logs (id, user_id, amount_ml, logged_at, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(id, userId, input.amount_ml, input.logged_at || now, now);
    } else if (input.kind === 'sleep') {
      this.db
        .prepare(
          `INSERT INTO sleep_logs (id, user_id, sleep_start, sleep_end, duration_hours, quality_score, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, userId, input.sleep_start, input.sleep_end, input.duration_hours, input.quality_score ?? null, input.notes ?? null, now);
    }
    return { id };
  }

  // ---------- EDUCATION ----------

  getEducationOverview(userId: string) {
    return {
      subjects: this.db.prepare(`SELECT * FROM subjects WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as unknown as Subject[],
      studySessions: this.db.prepare(`SELECT * FROM study_sessions WHERE user_id = ? ORDER BY studied_at DESC LIMIT 60`).all(userId) as unknown as StudySession[],
      examinations: this.db.prepare(`SELECT * FROM examinations WHERE user_id = ? ORDER BY exam_date ASC`).all(userId) as unknown as Examination[],
      learningResources: this.db.prepare(`SELECT * FROM learning_resources WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as unknown as LearningResource[],
      certifications: this.db.prepare(`SELECT * FROM certifications WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as unknown as Certification[],
    };
  }

  createSubject(userId: string, raw: z.infer<typeof subjectCreateSchema>): Subject {
    const input = subjectCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO subjects (id, user_id, name, code, instructor, semester, target_hours_weekly, progress_percentage, schedule_summary, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, input.name, input.code ?? null, input.instructor ?? null, input.semester ?? null, input.target_hours_weekly, input.progress_percentage, input.schedule_summary ?? null, now, now);
    return this.db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id) as unknown as Subject;
  }

  createStudySession(userId: string, raw: z.infer<typeof studySessionCreateSchema>): StudySession {
    const input = studySessionCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO study_sessions (id, user_id, subject_id, topic, duration_minutes, session_type, focus_rating, notes, studied_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, input.subject_id ?? null, input.topic, input.duration_minutes, input.session_type, input.focus_rating ?? null, input.notes ?? null, input.studied_at || now, now);
    this.recordActivity(userId, 'education', 'study.logged', `Studied: ${input.topic} (${input.duration_minutes}m)`, null, id);
    return this.db.prepare(`SELECT * FROM study_sessions WHERE id = ?`).get(id) as unknown as StudySession;
  }

  createExamination(userId: string, raw: z.infer<typeof examinationCreateSchema>): Examination {
    const input = examinationCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO examinations (id, user_id, subject_id, title, exam_type, exam_date, location, syllabus, status, max_score, obtained_score, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, userId, input.subject_id ?? null, input.title, input.exam_type, input.exam_date, input.location ?? null, input.syllabus ?? null, input.status, input.max_score ?? null, input.obtained_score ?? null, now, now);
    return this.db.prepare(`SELECT * FROM examinations WHERE id = ?`).get(id) as unknown as Examination;
  }

  createCertification(userId: string, input: { title: string; issuer: string; credential_url?: string | null; issued_date?: string | null }) {
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO certifications (id, user_id, title, issuer, credential_url, issued_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'earned', ?, ?)`
      )
      .run(id, userId, input.title.trim(), input.issuer.trim(), input.credential_url ?? null, input.issued_date ?? null, now, now);
    return id;
  }

  // ---------- CAREER ----------

  getCareerOverview(userId: string) {
    return {
      applications: this.db.prepare(`SELECT * FROM job_applications WHERE user_id = ? ORDER BY updated_at DESC`).all(userId) as unknown as JobApplication[],
      achievements: this.db.prepare(`SELECT * FROM career_achievements WHERE user_id = ? ORDER BY achieved_date DESC`).all(userId) as unknown as CareerAchievement[],
    };
  }

  createJobApplication(userId: string, raw: z.infer<typeof jobApplicationCreateSchema>): JobApplication {
    const input = jobApplicationCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO job_applications (id, user_id, company, role_title, opportunity_type, status, source, source_reference, application_url,
          applied_date, assessment_deadline, interview_at, resume_version, compensation, location, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        input.company,
        input.role_title,
        input.opportunity_type,
        input.status,
        input.source,
        input.source_reference ?? null,
        input.application_url ?? null,
        input.applied_date ?? null,
        input.assessment_deadline ?? null,
        input.interview_at ?? null,
        input.resume_version ?? null,
        input.compensation ?? null,
        input.location ?? null,
        input.notes ?? null,
        now,
        now
      );
    this.recordActivity(userId, 'career', 'job.added', `Career: ${input.company} — ${input.role_title}`, input.status, id);
    return this.db.prepare(`SELECT * FROM job_applications WHERE id = ?`).get(id) as unknown as JobApplication;
  }

  updateJobApplicationStatus(userId: string, id: string, status: JobApplication['status']): boolean {
    return this.db.prepare(`UPDATE job_applications SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`).run(status, nowIso(), id, userId).changes > 0;
  }

  // ---------- FINANCE ----------

  getFinanceOverview(userId: string) {
    return {
      transactions: this.db.prepare(`SELECT * FROM transactions WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 100`).all(userId) as unknown as Transaction[],
      budgets: this.db.prepare(`SELECT * FROM budgets WHERE user_id = ? ORDER BY month_key DESC`).all(userId) as unknown as Budget[],
      savingsGoals: this.db.prepare(`SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as unknown as SavingsGoal[],
      subscriptions: (this.db.prepare(`SELECT * FROM subscriptions WHERE user_id = ? ORDER BY next_renewal_date ASC`).all(userId) as Array<Record<string, unknown>>).map((s) => ({
        ...(s as unknown as Subscription),
        is_active: Boolean(s.is_active),
      })),
    };
  }

  createTransaction(userId: string, raw: z.infer<typeof transactionCreateSchema>): Transaction {
    const input = transactionCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO transactions (id, user_id, tx_type, category, amount, currency, description, merchant, occurred_at, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`
      )
      .run(id, userId, input.tx_type, input.category, input.amount, input.currency, input.description, input.merchant ?? null, input.occurred_at || now, now, now);
    return this.db.prepare(`SELECT * FROM transactions WHERE id = ?`).get(id) as unknown as Transaction;
  }

  upsertBudget(userId: string, raw: z.infer<typeof budgetUpsertSchema>): Budget {
    const input = budgetUpsertSchema.parse(raw);
    const now = nowIso();
    const existing = this.db
      .prepare(`SELECT id FROM budgets WHERE user_id = ? AND category = ? AND month_key = ?`)
      .get(userId, input.category, input.month_key) as { id: string } | undefined;
    if (existing) {
      this.db
        .prepare(`UPDATE budgets SET monthly_limit = ?, currency = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
        .run(input.monthly_limit, input.currency, now, existing.id, userId);
      return this.db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(existing.id) as unknown as Budget;
    }
    const id = randomUUID();
    this.db
      .prepare(`INSERT INTO budgets (id, user_id, category, month_key, monthly_limit, currency, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, userId, input.category, input.month_key, input.monthly_limit, input.currency, now, now);
    return this.db.prepare(`SELECT * FROM budgets WHERE id = ?`).get(id) as unknown as Budget;
  }

  createSavingsGoal(userId: string, input: { title: string; target_amount: number; current_amount?: number; target_date?: string | null }) {
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, target_date, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
      )
      .run(id, userId, input.title.trim(), input.target_amount, input.current_amount || 0, input.target_date ?? null, now, now);
    return id;
  }

  createSubscription(userId: string, input: { name: string; category?: string; amount: number; billing_cycle?: Subscription['billing_cycle']; next_renewal_date: string }) {
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO subscriptions (id, user_id, name, category, amount, billing_cycle, next_renewal_date, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(id, userId, input.name.trim(), input.category || 'Software', input.amount, input.billing_cycle || 'monthly', input.next_renewal_date, now, now);
    return id;
  }

  // ---------- GOALS & HABITS ----------

  getGoalsAndHabits(userId: string) {
    const goals = (this.db.prepare(`SELECT * FROM goals WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as Array<Record<string, unknown>>).map((g) => ({
      ...(g as unknown as Goal),
      milestones: parseJson(g.milestones, []),
    }));
    const habits = (this.db.prepare(`SELECT * FROM habits WHERE user_id = ? ORDER BY created_at DESC`).all(userId) as Array<Record<string, unknown>>).map((h) => ({
      ...(h as unknown as Habit),
      is_active: Boolean(h.is_active),
    }));
    const habitLogs = this.db.prepare(`SELECT * FROM habit_logs WHERE user_id = ? ORDER BY log_date DESC LIMIT 200`).all(userId) as unknown as HabitLog[];
    return { goals, habits, habitLogs };
  }

  createGoal(userId: string, raw: z.infer<typeof goalCreateSchema>): Goal {
    const input = goalCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO goals (id, user_id, title, description, horizon, category, target_value, current_value, unit, target_date, status, milestones, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '[]', ?, ?)`
      )
      .run(id, userId, input.title, input.description ?? null, input.horizon, input.category, input.target_value, input.current_value, input.unit, input.target_date ?? null, now, now);
    return this.getGoalsAndHabits(userId).goals.find((g) => g.id === id)!;
  }

  updateGoalProgress(userId: string, goalId: string, currentValue: number): Goal | null {
    const goal = this.getGoalsAndHabits(userId).goals.find((g) => g.id === goalId);
    if (!goal) return null;
    const status = currentValue >= goal.target_value ? 'completed' : 'active';
    this.db
      .prepare(`UPDATE goals SET current_value = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(Math.max(0, currentValue), status, nowIso(), goalId, userId);
    return this.getGoalsAndHabits(userId).goals.find((g) => g.id === goalId)!;
  }

  createHabit(userId: string, raw: z.infer<typeof habitCreateSchema>): Habit {
    const input = habitCreateSchema.parse(raw);
    const id = randomUUID();
    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO habits (id, user_id, title, description, category, frequency, target_count, current_streak, best_streak, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?)`
      )
      .run(id, userId, input.title, input.description ?? null, input.category, input.frequency, input.target_count, now, now);
    return this.getGoalsAndHabits(userId).habits.find((h) => h.id === id)!;
  }

  logHabitForDate(userId: string, habitId: string, logDate?: string): Habit | null {
    const profile = this.getProfile(userId);
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const dateKey = logDate || getUserDateKey(new Date(), tz);
    const habit = this.getGoalsAndHabits(userId).habits.find((h) => h.id === habitId);
    if (!habit) return null;

    const existing = this.db
      .prepare(`SELECT id, completed_count FROM habit_logs WHERE habit_id = ? AND log_date = ? AND user_id = ?`)
      .get(habitId, dateKey, userId) as { id: string; completed_count: number } | undefined;

    if (existing) {
      const next = existing.completed_count > 0 ? 0 : habit.target_count;
      this.db.prepare(`UPDATE habit_logs SET completed_count = ? WHERE id = ?`).run(next, existing.id);
    } else {
      this.db
        .prepare(`INSERT INTO habit_logs (id, user_id, habit_id, log_date, completed_count, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), userId, habitId, dateKey, habit.target_count, nowIso());
    }

    const logs = this.db.prepare(`SELECT * FROM habit_logs WHERE habit_id = ? AND user_id = ?`).all(habitId, userId) as unknown as HabitLog[];
    const streak = computeHabitStreak(logs, getUserDateKey(new Date(), tz));
    this.db
      .prepare(`UPDATE habits SET current_streak = ?, best_streak = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
      .run(streak.currentStreak, Math.max(habit.best_streak, streak.bestStreak), nowIso(), habitId, userId);

    return this.getGoalsAndHabits(userId).habits.find((h) => h.id === habitId)!;
  }

  // ---------- INTEGRATIONS, COMMUNICATION INBOX & AUTOMATION ----------

  listIntegrations(userId: string): {
    connections: IntegrationConnection[];
    syncLogs: IntegrationSyncLog[];
    rules: AutomationRule[];
    runs: AutomationRun[];
  } {
    this.ensureDefaultIntegrationsAndRules(userId);
    const connections = (this.db.prepare(`SELECT * FROM integration_connections WHERE user_id = ? ORDER BY provider ASC`).all(userId) as Array<Record<string, unknown>>).map((c) => ({
      id: String(c.id),
      user_id: String(c.user_id),
      provider: c.provider as IntegrationProvider,
      sub_mode: String(c.sub_mode),
      status: c.status as IntegrationConnection['status'],
      account_email: (c.account_email as string) ?? null,
      account_name: (c.account_name as string) ?? null,
      external_account_id: (c.external_account_id as string) ?? null,
      scopes: parseJson<string[]>(c.scopes, []),
      last_synced_at: (c.last_synced_at as string) ?? null,
      last_error: (c.last_error as string) ?? null,
      config: parseJson<Record<string, unknown>>(c.config, {}),
      created_at: String(c.created_at),
      updated_at: String(c.updated_at),
    }));
    const syncLogs = this.db.prepare(`SELECT * FROM integration_sync_logs WHERE user_id = ? ORDER BY started_at DESC LIMIT 30`).all(userId) as unknown as IntegrationSyncLog[];
    const rules = (this.db.prepare(`SELECT * FROM automation_rules WHERE user_id = ? ORDER BY created_at ASC`).all(userId) as Array<Record<string, unknown>>).map((r) => ({
      ...(r as unknown as AutomationRule),
      condition_json: parseJson(r.condition_json, {}),
      requires_approval: Boolean(r.requires_approval),
      is_enabled: Boolean(r.is_enabled),
    }));
    const runs = this.db.prepare(`SELECT * FROM automation_runs WHERE user_id = ? ORDER BY executed_at DESC LIMIT 30`).all(userId) as unknown as AutomationRun[];
    return { connections, syncLogs, rules, runs };
  }

  saveVerifiedIntegrationTokens(
    userId: string,
    params: {
      provider: IntegrationProvider;
      subMode?: string;
      accountEmail?: string | null;
      accountName?: string | null;
      externalAccountId?: string | null;
      accessToken: string;
      refreshToken?: string | null;
      expiresAt?: string | null;
      scopes: string[];
    }
  ): IntegrationConnection {
    this.ensureDefaultIntegrationsAndRules(userId);
    const now = nowIso();
    const subMode = params.subMode || 'standard';
    this.db
      .prepare(
        `UPDATE integration_connections
         SET status = 'connected', account_email = ?, account_name = ?, external_account_id = ?,
             encrypted_access_token = ?, encrypted_refresh_token = ?, token_expires_at = ?,
             scopes = ?, last_error = NULL, updated_at = ?
         WHERE user_id = ? AND provider = ? AND sub_mode = ?`
      )
      .run(
        params.accountEmail ?? null,
        params.accountName ?? null,
        params.externalAccountId ?? null,
        encryptSecret(params.accessToken),
        params.refreshToken ? encryptSecret(params.refreshToken) : null,
        params.expiresAt ?? null,
        JSON.stringify(params.scopes),
        now,
        userId,
        params.provider,
        subMode
      );
    this.recordAudit(userId, 'user', 'integration.connected', 'integration', params.provider, { scopes: params.scopes });
    return this.listIntegrations(userId).connections.find((c) => c.provider === params.provider && c.sub_mode === subMode)!;
  }

  recordIntegrationError(userId: string, provider: IntegrationProvider, errorMessage: string, status: IntegrationConnection['status'] = 'failed') {
    this.ensureDefaultIntegrationsAndRules(userId);
    const now = nowIso();
    this.db
      .prepare(`UPDATE integration_connections SET status = ?, last_error = ?, updated_at = ? WHERE user_id = ? AND provider = ? AND sub_mode = 'standard'`)
      .run(status, errorMessage, now, userId, provider);
    this.db
      .prepare(
        `INSERT INTO integration_sync_logs (id, user_id, provider, status, items_fetched, items_created, duplicates_skipped, conflicts_flagged, error_message, started_at, completed_at)
         VALUES (?, ?, ?, 'failed', 0, 0, 0, 0, ?, ?, ?)`
      )
      .run(randomUUID(), userId, provider, errorMessage, now, now);
  }

  async syncGmailNotifications(
    userId: string,
    options?: { fetchImpl?: typeof fetch; maxMessages?: number; rescan?: boolean }
  ): Promise<GmailSyncResult> {
    this.ensureDefaultIntegrationsAndRules(userId);
    return executeGmailSyncWithAdapter(
      {
        getGmailConnection: async () => {
          const row = this.db
            .prepare(
              `SELECT id, status, encrypted_access_token, encrypted_refresh_token, token_expires_at, config
               FROM integration_connections
               WHERE user_id = ? AND provider = 'gmail' AND sub_mode = 'standard'`
            )
            .get(userId) as StoredIntegrationSecretRow | undefined;
          return row ?? null;
        },
        getHistoryCursor: async (connectionId) => {
          const cur = this.db
            .prepare(`SELECT cursor_value FROM sync_cursors WHERE connection_id = ? AND cursor_key = 'gmail_history_id'`)
            .get(connectionId) as { cursor_value?: string } | undefined;
          return cur?.cursor_value ?? null;
        },
        updateAccessToken: async (connectionId, accessToken, expiresAt) => {
          this.db
            .prepare(`UPDATE integration_connections SET encrypted_access_token = ?, token_expires_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
            .run(encryptSecret(accessToken), expiresAt, nowIso(), connectionId, userId);
        },
        markPermissionExpired: async (message) => {
          this.recordIntegrationError(userId, 'gmail', message, 'permission_expired');
        },
        recordSyncFailure: async (message) => {
          const current = this.listIntegrations(userId).connections.find((c) => c.provider === 'gmail');
          const nextStatus = current?.status === 'not_connected' ? 'not_connected' : 'failed';
          this.recordIntegrationError(userId, 'gmail', message, nextStatus);
        },
        ingestMessage: async (item) => this.ingestExternalMessage(userId, item),
        finalizeSyncSuccess: async ({ connectionId, nextHistoryId, itemsFetched, itemsCreated, duplicatesSkipped, conflictsFlagged, startedAt }) => {
          const completedAt = nowIso();
          if (nextHistoryId) {
            this.db
              .prepare(
                `INSERT INTO sync_cursors (id, user_id, connection_id, cursor_key, cursor_value, updated_at)
                 VALUES (?, ?, ?, 'gmail_history_id', ?, ?)
                 ON CONFLICT(connection_id, cursor_key) DO UPDATE SET cursor_value = excluded.cursor_value, updated_at = excluded.updated_at`
              )
              .run(randomUUID(), userId, connectionId, nextHistoryId, completedAt);
          }
          this.db
            .prepare(`UPDATE integration_connections SET last_synced_at = ?, last_error = NULL, status = 'connected', updated_at = ? WHERE id = ? AND user_id = ?`)
            .run(completedAt, completedAt, connectionId, userId);
          this.db
            .prepare(
              `INSERT INTO integration_sync_logs (id, user_id, connection_id, provider, status, items_fetched, items_created, duplicates_skipped, conflicts_flagged, started_at, completed_at)
               VALUES (?, ?, ?, 'gmail', ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              randomUUID(),
              userId,
              connectionId,
              conflictsFlagged > 0 ? 'partial' : 'succeeded',
              itemsFetched,
              itemsCreated,
              duplicatesSkipped,
              conflictsFlagged,
              startedAt,
              completedAt
            );
          if (itemsCreated > 0) {
            this.recordActivity(userId, 'inbox', 'gmail.synced', `Synced ${itemsCreated} Gmail notification email(s)`);
          }
          this.recordAudit(userId, 'user', 'integration.synced', 'integration', 'gmail', {
            itemsFetched,
            itemsCreated,
            duplicatesSkipped,
          });
        },
      },
      options
    );
  }

  disconnectIntegration(userId: string, provider: IntegrationProvider): boolean {
    const ch = this.db
      .prepare(
        `UPDATE integration_connections
         SET status = 'disconnected', encrypted_access_token = NULL, encrypted_refresh_token = NULL, token_expires_at = NULL, scopes = '[]', last_error = NULL, updated_at = ?
         WHERE user_id = ? AND provider = ?`
      )
      .run(nowIso(), userId, provider).changes;
    this.recordAudit(userId, 'user', 'integration.disconnected', 'integration', provider);
    return ch > 0;
  }

  updateGmailTrackingConfig(
    userId: string,
    params: { trackedSenders: string[]; trackAllRecent: boolean }
  ): IntegrationConnection | null {
    this.ensureDefaultIntegrationsAndRules(userId);
    const cleaned = [
      ...new Set(
        params.trackedSenders
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s.length >= 3 && s.length <= 140)
          .slice(0, 30)
      ),
    ];
    const current = this.listIntegrations(userId).connections.find((c) => c.provider === 'gmail');
    const nextConfig = {
      ...(current?.config || {}),
      tracked_senders: cleaned,
      track_all_recent: Boolean(params.trackAllRecent),
    };
    this.db
      .prepare(`UPDATE integration_connections SET config = ?, updated_at = ? WHERE user_id = ? AND provider = 'gmail' AND sub_mode = 'standard'`)
      .run(JSON.stringify(nextConfig), nowIso(), userId);
    return this.listIntegrations(userId).connections.find((c) => c.provider === 'gmail') ?? null;
  }

  toggleAutomationRule(userId: string, ruleId: string, enabled: boolean): boolean {
    return (
      this.db
        .prepare(`UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
        .run(enabled ? 1 : 0, nowIso(), ruleId, userId).changes > 0
    );
  }

  listInbox(userId: string, filter?: InboxCategory | 'all'): {
    messages: ImportedMessage[];
    approvals: AutomationApproval[];
    opportunities: ExtractedOpportunity[];
  } {
    const allMsgs = (this.db
      .prepare(`SELECT * FROM imported_messages WHERE user_id = ? ORDER BY received_at DESC`)
      .all(userId) as Array<Record<string, unknown>>).map((m) => ({
        ...(m as unknown as ImportedMessage),
        is_read: Boolean(m.is_read),
        is_important: Boolean(m.is_important),
        conflict_detected: Boolean(m.conflict_detected),
        conflict_details: m.conflict_details ? parseJson(m.conflict_details, null) : null,
      }));

    const messages =
      !filter || filter === 'all'
        ? allMsgs
        : filter === 'important'
          ? allMsgs.filter((m) => m.is_important || m.category === 'important' || m.conflict_detected)
          : allMsgs.filter((m) => m.category === filter);

    const approvals = (this.db
      .prepare(`SELECT * FROM automation_approvals WHERE user_id = ? ORDER BY created_at DESC`)
      .all(userId) as Array<Record<string, unknown>>).map((a) => ({
        ...(a as unknown as AutomationApproval),
        proposed_payload: parseJson<Record<string, unknown>>(a.proposed_payload, {}),
      }));

    const opportunities = this.db
      .prepare(`SELECT * FROM extracted_opportunities WHERE user_id = ? ORDER BY created_at DESC`)
      .all(userId) as unknown as ExtractedOpportunity[];

    return { messages, approvals, opportunities };
  }

  async ingestExternalMessage(
    userId: string,
    rawInput: z.infer<typeof messageIngestSchema>
  ): Promise<{
    duplicate: boolean;
    message?: ImportedMessage;
    approval?: AutomationApproval;
    conflictDetected: boolean;
  }> {
    const input = messageIngestSchema.parse(rawInput);
    const receivedAt = input.received_at || nowIso();
    const cleanSubject = sanitizeUntrustedText(input.subject, 260);
    const cleanBody = sanitizeUntrustedText(input.body_text, 12000);
    const externalId = input.external_id || `${input.provider}-${computeMessageDedupHash({ provider: input.provider, sender: input.sender_name, subject: cleanSubject, receivedDateIso: receivedAt }).slice(0, 16)}`;

    const dedupHash = computeMessageDedupHash({
      provider: input.provider,
      sender: input.sender_name,
      subject: cleanSubject,
      receivedDateIso: receivedAt,
    });

    const dup = this.db
      .prepare(`SELECT id FROM imported_messages WHERE user_id = ? AND (dedup_hash = ? OR (provider = ? AND external_id = ?))`)
      .get(userId, dedupHash, input.provider, externalId);

    if (dup) {
      return { duplicate: true, conflictDetected: false };
    }

    const intel = extractStructuredMessageData({
      provider: input.provider,
      senderName: input.sender_name,
      senderHandle: input.sender_handle,
      subject: cleanSubject,
      bodyText: cleanBody,
      sourceUrl: input.source_url,
    });

    const conflict = detectDeadlineConflict({
      incomingTitle: intel.eventName,
      incomingDeadlineIso: intel.deadlineAt,
      existingHackathons: this.listHackathons(userId),
      existingTasks: this.listTasks(userId),
      existingJobs: this.getCareerOverview(userId).applications,
    });

    const msgId = randomUUID();
    const now = nowIso();
    const isImportant = intel.category === 'hackathons' || intel.category === 'career' || intel.category === 'deadlines' || conflict.hasConflict;

    this.db
      .prepare(
        `INSERT INTO imported_messages (id, user_id, provider, external_id, dedup_hash, sender_name, sender_handle, subject,
          body_preview, raw_excerpt, received_at, category, extracted_summary, confidence_score, is_read, is_important,
          triage_status, conflict_detected, conflict_details, source_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', ?, ?, ?, ?, ?)`
      )
      .run(
        msgId,
        userId,
        input.provider,
        externalId,
        dedupHash,
        input.sender_name,
        input.sender_handle ?? null,
        cleanSubject,
        cleanBody.slice(0, 280),
        cleanBody.slice(0, 2000),
        receivedAt,
        intel.category,
        intel.extractedSummary,
        intel.confidenceScore,
        isImportant ? 1 : 0,
        conflict.hasConflict ? 1 : 0,
        conflict.hasConflict ? JSON.stringify(conflict) : null,
        input.source_url ?? intel.eventLink,
        now,
        now
      );

    if (intel.opportunityType) {
      const oppHash = computeOpportunityDedupHash(intel.eventName, intel.organization);
      const existingOpp = this.db
        .prepare(`SELECT id FROM extracted_opportunities WHERE user_id = ? AND dedup_hash = ?`)
        .get(userId, oppHash);
      if (!existingOpp) {
        this.db
          .prepare(
            `INSERT INTO extracted_opportunities (id, user_id, message_id, opportunity_type, title, organization, source_type,
              deadline_at, event_url, submission_url, dedup_hash, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'suggested', ?, ?)`
          )
          .run(
            randomUUID(),
            userId,
            msgId,
            intel.opportunityType,
            intel.eventName,
            intel.organization,
            intel.sourceType,
            intel.deadlineAt,
            intel.eventLink,
            intel.submissionLink,
            oppHash,
            now,
            now
          );
      }
    }

    const approvalId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO automation_approvals (id, user_id, message_id, action_type, title, summary, proposed_payload,
          conflict_warning, confidence_score, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
      .run(
        approvalId,
        userId,
        msgId,
        intel.suggestedActionType,
        intel.eventName,
        intel.extractedSummary,
        JSON.stringify(intel.proposedPayload),
        conflict.hasConflict ? conflict.message ?? 'Date conflict detected' : null,
        intel.confidenceScore,
        now,
        now
      );

    this.db
      .prepare(
        `INSERT INTO automation_runs (id, user_id, trigger_source, status, input_summary, result_summary, executed_at, created_at)
         VALUES (?, ?, ?, 'pending_approval', ?, ?, ?, ?)`
      )
      .run(randomUUID(), userId, input.provider, cleanSubject, `Queued ${intel.suggestedActionType} for approval`, now, now);

    const inbox = this.listInbox(userId);
    return {
      duplicate: false,
      message: inbox.messages.find((m) => m.id === msgId),
      approval: inbox.approvals.find((a) => a.id === approvalId),
      conflictDetected: conflict.hasConflict,
    };
  }

  decideApproval(
    userId: string,
    approvalId: string,
    rawDecision: z.infer<typeof approvalDecisionSchema>
  ): { approval: AutomationApproval; createdEntityId: string | null; createdEntityType: string | null } | null {
    const decision = approvalDecisionSchema.parse(rawDecision);
    const existing = this.listInbox(userId).approvals.find((a) => a.id === approvalId);
    if (!existing) return null;

    const now = nowIso();
    if (decision.decision === 'reject') {
      this.db
        .prepare(`UPDATE automation_approvals SET status = 'rejected', reviewed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
        .run(now, now, approvalId, userId);
      if (existing.message_id) {
        this.db
          .prepare(`UPDATE imported_messages SET triage_status = 'rejected', is_read = 1, updated_at = ? WHERE id = ? AND user_id = ?`)
          .run(now, existing.message_id, userId);
      }
      return { approval: this.listInbox(userId).approvals.find((a) => a.id === approvalId)!, createdEntityId: null, createdEntityType: null };
    }

    const actionType = decision.action_type || existing.action_type;
    const payload = { ...existing.proposed_payload, ...(decision.edited_payload || {}) };
    const title = String(payload.title || existing.title || 'Follow-up Item').slice(0, 180);
    const deadlineAt = typeof payload.deadline_at === 'string' && payload.deadline_at ? payload.deadline_at : null;
    const org = String(payload.organization || 'External Source');
    const eventUrl = typeof payload.event_url === 'string' ? payload.event_url : null;

    let createdEntityId: string | null = null;
    let createdEntityType: string | null = null;

    if (actionType === 'create_task') {
      const t = this.createTask(userId, {
        title,
        description: existing.summary,
        priority: 'high',
        status: 'todo',
        category: String(payload.category || 'Inbox'),
        due_at: deadlineAt,
        is_recurring: false,
        progress_percentage: 0,
        source_provider: String(payload.source_provider || 'inbox'),
        source_reference: existing.message_id,
      });
      createdEntityId = t.id;
      createdEntityType = 'task';
    } else if (actionType === 'create_reminder') {
      const r = this.createReminder(userId, {
        title,
        message: existing.summary,
        remind_at: deadlineAt || new Date(Date.now() + 3600000 * 4).toISOString(),
        channel: 'in_app',
      });
      createdEntityId = r.id;
      createdEntityType = 'reminder';
    } else if (actionType === 'add_hackathon') {
      const h = this.createHackathon(userId, {
        name: title,
        organizer: org,
        platform_source: String(payload.source_provider || '') === 'unstop' ? 'unstop' : 'gmail',
        source_reference: existing.message_id,
        submission_deadline: deadlineAt,
        status: 'registered',
        event_url: eventUrl,
        notes: existing.summary,
      });
      createdEntityId = h.id;
      createdEntityType = 'hackathon';
    } else if (actionType === 'add_career_opportunity') {
      const j = this.createJobApplication(userId, {
        company: org,
        role_title: title,
        opportunity_type: /intern/i.test(title) ? 'internship' : 'full_time',
        status: 'applied',
        source: String(payload.source_provider || '') === 'unstop' ? 'unstop' : 'gmail',
        source_reference: existing.message_id,
        application_url: eventUrl,
        assessment_deadline: deadlineAt,
        notes: existing.summary,
      });
      createdEntityId = j.id;
      createdEntityType = 'job_application';
    } else if (actionType === 'add_calendar_event') {
      const start = deadlineAt || new Date(Date.now() + 86400000).toISOString();
      const end = new Date(Date.parse(start) + 3600000).toISOString();
      const ev = this.createCalendarEvent(userId, {
        title,
        description: existing.summary,
        category: String(payload.category || 'Inbox'),
        start_at: start,
        end_at: end,
        all_day: false,
        provider: 'gmail',
        source_url: eventUrl,
      });
      createdEntityId = ev.id;
      createdEntityType = 'calendar_event';
    } else if (actionType === 'add_project_update') {
      const firstProj = this.listProjects(userId)[0];
      if (firstProj) {
        createdEntityId = this.addProjectUpdate(userId, firstProj.id, {
          title,
          details: existing.summary,
          source: 'inbox_approval',
        });
        createdEntityType = 'project_update';
      } else {
        const t = this.createTask(userId, {
          title,
          description: existing.summary,
          priority: 'medium',
          status: 'todo',
          category: 'Projects',
          due_at: deadlineAt,
          is_recurring: false,
          progress_percentage: 0,
        });
        createdEntityId = t.id;
        createdEntityType = 'task';
      }
    }

    const nextStatus = decision.decision === 'edit' ? 'edited' : 'approved';
    this.db
      .prepare(
        `UPDATE automation_approvals
         SET status = ?, action_type = ?, proposed_payload = ?, reviewed_at = ?, created_entity_type = ?, created_entity_id = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(nextStatus, actionType, JSON.stringify(payload), now, createdEntityType, createdEntityId, now, approvalId, userId);

    if (existing.message_id) {
      this.db
        .prepare(`UPDATE imported_messages SET triage_status = ?, is_read = 1, updated_at = ? WHERE id = ? AND user_id = ?`)
        .run(nextStatus, now, existing.message_id, userId);
    }

    this.recordAudit(userId, 'user', 'automation.approved', createdEntityType || 'approval', createdEntityId || approvalId);
    return {
      approval: this.listInbox(userId).approvals.find((a) => a.id === approvalId)!,
      createdEntityId,
      createdEntityType,
    };
  }

  // ---------- RULE-BASED AUTOMATION & ICS CALENDAR ----------

  importIcsEvents(userId: string, icsText: string): { created: number; skipped: number } {
    const parsed = parseIcsCalendarEvents(icsText);
    const existing = this.listCalendarEvents(userId);
    let created = 0;
    let skipped = 0;
    for (const ev of parsed) {
      const dup = existing.some(
        (x) => (x.external_event_id && x.external_event_id === ev.uid) || (x.title === ev.title && x.start_at === ev.start_at)
      );
      if (dup) {
        skipped += 1;
        continue;
      }
      const id = randomUUID();
      const now = nowIso();
      this.db
        .prepare(
          `INSERT INTO calendar_events (id, user_id, title, description, category, start_at, end_at, all_day, location, provider, external_event_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'Imported', ?, ?, 0, ?, 'manual', ?, ?, ?)`
        )
        .run(id, userId, ev.title, ev.description, ev.start_at, ev.end_at, ev.location, ev.uid, now, now);
      created += 1;
    }
    if (created > 0) {
      this.recordActivity(userId, 'planner', 'calendar.ics_import', `Imported ${created} ICS calendar event(s)`);
    }
    return { created, skipped };
  }

  exportIcsEvents(userId: string): string {
    return exportCalendarEventsToIcs(this.listCalendarEvents(userId));
  }

  runRuleBasedAutomation(userId: string): {
    report: RuleAutomationReport;
    createdRemindersCount: number;
    updatedProjectsCount: number;
  } {
    const profile = this.getProfile(userId);
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const tasks = this.listTasks(userId);
    const calendarEvents = this.listCalendarEvents(userId);
    const hackathons = this.listHackathons(userId);
    const hackathonRounds = (this.db
      .prepare(`SELECT * FROM hackathon_rounds WHERE user_id = ?`)
      .all(userId) as Array<Record<string, unknown>>).map((r) => ({
        ...(r as unknown as HackathonRound),
        checklist: parseJson(r.checklist, []),
      }));
    const projects = this.listProjects(userId);
    const projectMilestones = (this.db
      .prepare(`SELECT * FROM project_milestones WHERE user_id = ?`)
      .all(userId) as Array<Record<string, unknown>>).map((m) => ({
        ...(m as unknown as ProjectMilestone),
        is_completed: Boolean(m.is_completed),
      }));
    const edu = this.getEducationOverview(userId);
    const gh = this.getGoalsAndHabits(userId);
    const fin = this.getFinanceOverview(userId);
    const pendingApprovalsCount = this.listInbox(userId).approvals.filter((a) => a.status === 'pending').length;

    const report = runRuleBasedAutomationSuite({
      timezone: tz,
      tasks,
      calendarEvents,
      hackathons,
      hackathonRounds,
      projects,
      projectMilestones,
      studySessions: edu.studySessions,
      goals: gh.goals,
      habits: gh.habits,
      habitLogs: gh.habitLogs,
      transactions: fin.transactions,
      pendingApprovalsCount,
    });

    // Generate reminders for tasks due within 24h if not already reminded
    const existingReminders = this.listReminders(userId);
    let createdRemindersCount = 0;
    for (const dt of report.dueSoonTasks) {
      const exists = existingReminders.some((r) => r.entity_type === 'task' && r.entity_id === dt.id && r.status === 'scheduled');
      if (!exists) {
        this.createReminder(userId, {
          title: `Due soon: ${dt.title}`,
          message: `Scheduled by task automation rule (${dt.hoursRemaining}h remaining).`,
          remind_at: dt.due_at,
          channel: 'in_app',
          entity_type: 'task',
          entity_id: dt.id,
        });
        createdRemindersCount += 1;
      }
    }

    // Automatically mark 100%-complete active projects as completed
    let updatedProjectsCount = 0;
    for (const cp of report.completableProjects) {
      const updated = this.updateProject(userId, cp.projectId, { status: 'completed' });
      if (updated) {
        this.addProjectUpdate(userId, cp.projectId, {
          title: 'Project automatically marked Completed (100% progress)',
          source: 'manual',
        });
        updatedProjectsCount += 1;
      }
    }

    const now = nowIso();
    this.db
      .prepare(
        `INSERT INTO automation_runs (id, user_id, trigger_source, status, input_summary, result_summary, executed_at, created_at)
         VALUES (?, ?, 'daily_schedule', 'executed', 'Rule-based automation check', ?, ?, ?)`
      )
      .run(
        randomUUID(),
        userId,
        `${report.overdueTasks.length} overdue tasks, ${createdRemindersCount} reminders created, ${updatedProjectsCount} projects completed`,
        now,
        now
      );

    return { report, createdRemindersCount, updatedProjectsCount };
  }

  // ---------- DASHBOARD SNAPSHOT ----------

  getDashboardSnapshot(userId: string): DashboardSnapshot {
    const profile = this.getProfile(userId);
    const preferences = this.getPreferences(userId);
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const todayKey = getUserDateKey(new Date(), tz);

    const tasks = this.listTasks(userId);
    const tasksCompletedToday = tasks.filter((t) => t.status === 'completed' && t.completed_at && getUserDateKey(t.completed_at, tz) === todayKey).length;
    const tasksPendingList = tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress');
    const overdueTasksCount = tasksPendingList.filter((t) => t.due_at && Date.parse(t.due_at) < Date.now()).length;
    const dailyDenom = tasksCompletedToday + tasksPendingList.length;
    const dailyCompletionRatePct = dailyDenom > 0 ? Math.round((tasksCompletedToday / dailyDenom) * 100) : 0;

    const calendarEvents = this.listCalendarEvents(userId);
    const todaySchedule = calendarEvents.filter((e) => getUserDateKey(e.start_at, tz) === todayKey);

    const hackathons = this.listHackathons(userId);
    const activeHackathons = hackathons.filter((h) => !['completed', 'rejected'].includes(h.status));
    const hackathonRounds = (this.db
      .prepare(`SELECT * FROM hackathon_rounds WHERE user_id = ?`)
      .all(userId) as Array<Record<string, unknown>>).map((r) => ({
        ...(r as unknown as HackathonRound),
        checklist: parseJson(r.checklist, []),
      }));

    const projects = this.listProjects(userId);
    const activeProjects = projects.filter((p) => !['completed', 'archived'].includes(p.status));
    const projectMilestones = (this.db
      .prepare(`SELECT * FROM project_milestones WHERE user_id = ?`)
      .all(userId) as Array<Record<string, unknown>>).map((m) => ({
        ...(m as unknown as ProjectMilestone),
        is_completed: Boolean(m.is_completed),
      }));

    const gh = this.getGoalsAndHabits(userId);
    const activeHabits = gh.habits.filter((h) => h.is_active);
    const habitsCompletedToday = activeHabits.filter((h) =>
      gh.habitLogs.some((l) => l.habit_id === h.id && l.log_date === todayKey && l.completed_count > 0)
    ).length;

    const edu = this.getEducationOverview(userId);
    const focusMinutesToday = edu.studySessions
      .filter((s) => getUserDateKey(s.studied_at, tz) === todayKey)
      .reduce((acc, s) => acc + s.duration_minutes, 0);

    const productivityScore = calculateDailyProductivityScore({
      tasksCompletedToday,
      tasksDueTodayOrPending: tasksPendingList.length,
      habitsCompletedToday,
      activeHabitsCount: activeHabits.length,
      focusMinutesToday,
      focusTargetMinutes: preferences?.daily_focus_target_minutes ?? 240,
    });

    const career = this.getCareerOverview(userId);

    const upcomingDeadlines: DashboardSnapshot['upcomingDeadlines'] = [];
    for (const t of tasksPendingList) {
      if (t.due_at) upcomingDeadlines.push({ id: t.id, title: t.title, due_at: t.due_at, source_module: 'task', status: t.priority });
    }
    for (const h of activeHackathons) {
      if (h.submission_deadline) upcomingDeadlines.push({ id: h.id, title: h.name, due_at: h.submission_deadline, source_module: 'hackathon', status: h.status });
    }
    for (const ex of edu.examinations) {
      if (ex.status === 'upcoming') upcomingDeadlines.push({ id: ex.id, title: ex.title, due_at: ex.exam_date, source_module: 'exam', status: ex.exam_type });
    }
    for (const j of career.applications) {
      const dt = j.interview_at || j.assessment_deadline;
      if (dt && !['rejected', 'withdrawn'].includes(j.status)) {
        upcomingDeadlines.push({ id: j.id, title: `${j.company} — ${j.role_title}`, due_at: dt, source_module: 'career', status: j.status });
      }
    }
    upcomingDeadlines.sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));

    const activeGoals = gh.goals.filter((g) => g.status === 'active');
    const averageGoalPct =
      activeGoals.length > 0
        ? Math.round(activeGoals.reduce((acc, g) => acc + Math.min(100, (g.current_value / (g.target_value || 1)) * 100), 0) / activeGoals.length)
        : 0;

    const health = this.getHealthOverview(userId);
    const isLocked = profile?.health_privacy_locked ?? true;
    const todayWaterMl = isLocked
      ? 0
      : health.waterLogs
        .filter((w) => getUserDateKey(w.logged_at, tz) === todayKey)
        .reduce((acc, w) => acc + w.amount_ml, 0);
    const workoutsThisWeek = isLocked
      ? 0
      : health.workouts.filter((w) => Date.parse(w.performed_at) >= Date.now() - 7 * 86400000).length;

    const recentActivities = this.db
      .prepare(`SELECT * FROM activity_events WHERE user_id = ? ORDER BY occurred_at DESC LIMIT 8`)
      .all(userId) as unknown as ActivityEvent[];

    const inbox = this.listInbox(userId);
    const pendingApprovals = inbox.approvals.filter((a) => a.status === 'pending');

    const fin = this.getFinanceOverview(userId);
    const ruleSuite = runRuleBasedAutomationSuite({
      timezone: tz,
      tasks,
      calendarEvents,
      hackathons,
      hackathonRounds,
      projects,
      projectMilestones,
      studySessions: edu.studySessions,
      goals: gh.goals,
      habits: gh.habits,
      habitLogs: gh.habitLogs,
      transactions: fin.transactions,
      pendingApprovalsCount: pendingApprovals.length,
    });
    const alerts: AutomationAlert[] = [...ruleSuite.alerts];
    if (upcomingDeadlines[0]) {
      alerts.push({
        id: 'rule-next-deadline',
        category: upcomingDeadlines[0].source_module,
        title: `Next deadline: ${upcomingDeadlines[0].title}`,
        summary: `Due ${upcomingDeadlines[0].due_at.slice(0, 10)} (${upcomingDeadlines[0].source_module}).`,
        severity: 'info',
        action_label: 'View Deadlines',
        action_href: upcomingDeadlines[0].source_module === 'hackathon' ? '/hackathons' : '/planner',
        created_at: nowIso(),
      });
    }

    const upcomingReminders = this.listReminders(userId).filter((r) => r.status === 'scheduled').slice(0, 6);

    return {
      profile,
      preferences,
      productivityScore,
      tasksCompletedToday,
      tasksPending: tasksPendingList.length,
      todaySchedule,
      upcomingDeadlines: upcomingDeadlines.slice(0, 8),
      activeHackathons: activeHackathons.slice(0, 5),
      activeProjects: activeProjects.slice(0, 5),
      goalsSummary: {
        activeCount: activeGoals.length,
        averageProgressPct: averageGoalPct,
        items: activeGoals.slice(0, 4),
      },
      healthSummary: {
        isLocked,
        latestWeightKg: isLocked ? null : (health.healthLogs.find((h) => h.weight_kg !== null)?.weight_kg ?? null),
        todayWaterMl,
        waterTargetMl: preferences?.daily_water_target_ml ?? 2500,
        lastSleepHours: isLocked ? null : (health.sleepLogs[0]?.duration_hours ?? null),
        workoutsThisWeek,
      },
      recentActivities,
      alerts,
      pendingApprovalsCount: pendingApprovals.length,
      upcomingReminders,
      overdueTasksCount,
      dailyCompletionRatePct,
    };
  }

  // ---------- GLOBAL SEARCH, EXPORT & DELETION ----------

  globalSearch(userId: string, query: string) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ module: string; id: string; title: string; subtitle: string; href: string }> = [];

    for (const t of this.listTasks(userId)) {
      if (t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)) {
        results.push({ module: 'Planner', id: t.id, title: t.title, subtitle: `${t.priority} · ${t.status}`, href: '/planner' });
      }
    }
    for (const h of this.listHackathons(userId)) {
      if (h.name.toLowerCase().includes(q) || h.organizer.toLowerCase().includes(q)) {
        results.push({ module: 'Hackathons', id: h.id, title: h.name, subtitle: `${h.organizer} · ${h.status}`, href: `/hackathons/${h.id}` });
      }
    }
    for (const p of this.listProjects(userId)) {
      if (p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)) {
        results.push({ module: 'Projects', id: p.id, title: p.name, subtitle: `${p.status} · ${p.progress_percentage}%`, href: `/projects/${p.id}` });
      }
    }
    for (const m of this.listInbox(userId).messages) {
      if (m.subject.toLowerCase().includes(q) || m.sender_name.toLowerCase().includes(q)) {
        results.push({ module: 'Inbox', id: m.id, title: m.subject, subtitle: `${m.provider} · ${m.sender_name}`, href: '/inbox' });
      }
    }
    for (const j of this.getCareerOverview(userId).applications) {
      if (j.company.toLowerCase().includes(q) || j.role_title.toLowerCase().includes(q)) {
        results.push({ module: 'Career', id: j.id, title: `${j.company} — ${j.role_title}`, subtitle: j.status, href: '/career' });
      }
    }
    return results.slice(0, 20);
  }

  exportAllUserData(userId: string) {
    return {
      exportedAt: nowIso(),
      profile: this.getProfile(userId),
      preferences: this.getPreferences(userId),
      tasks: this.listTasks(userId),
      routines: this.listRoutines(userId),
      calendarEvents: this.listCalendarEvents(userId),
      hackathons: this.listHackathons(userId),
      projects: this.listProjects(userId),
      health: this.getHealthOverview(userId),
      education: this.getEducationOverview(userId),
      career: this.getCareerOverview(userId),
      finance: this.getFinanceOverview(userId),
      goalsAndHabits: this.getGoalsAndHabits(userId),
      reminders: this.listReminders(userId),
      inbox: this.listInbox(userId),
      integrations: this.listIntegrations(userId).connections.map(({ ...c }) => c),
    };
  }

  deleteUserAccount(userId: string): boolean {
    const tables = [
      'automation_runs', 'automation_rules',
      'automation_approvals', 'extracted_opportunities', 'imported_messages', 'integration_sync_logs',
      'integration_connections', 'reminders', 'habit_logs', 'habits', 'goals',
      'subscriptions', 'savings_goals', 'budgets', 'transactions',
      'career_achievements', 'job_applications', 'certifications', 'learning_resources',
      'examinations', 'study_sessions', 'subjects', 'activity_logs', 'sleep_logs', 'workouts',
      'water_logs', 'nutrition_logs', 'health_logs', 'project_updates', 'project_resources',
      'project_tasks', 'project_milestones', 'project_members', 'projects',
      'hackathon_achievements', 'hackathon_submissions', 'hackathon_rounds', 'hackathon_members',
      'hackathon_registrations', 'hackathons', 'calendar_events', 'routine_items', 'routines',
      'tasks', 'activity_events', 'audit_logs', 'user_preferences',
    ];
    for (const t of tables) {
      this.db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(userId);
    }
    this.db.prepare(`DELETE FROM profiles WHERE id = ?`).run(userId);
    const res = this.db.prepare(`DELETE FROM local_users WHERE id = ?`).run(userId);
    return res.changes > 0;
  }
}
