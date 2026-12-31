import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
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
import { encryptSecret } from './crypto';
import { executeGmailSyncWithAdapter, type GmailSyncResult, type StoredIntegrationSecretRow } from './gmail-sync';

const ALL_PROVIDERS: IntegrationProvider[] = ['gmail', 'unstop', 'whatsapp', 'google_calendar', 'github'];

function nowIso(): string {
  return new Date().toISOString();
}

export class SupabaseUserRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  private async recordActivity(
    userId: string,
    module: string,
    eventType: string,
    title: string,
    description?: string | null,
    entityId?: string | null
  ) {
    await this.supabase.from('activity_events').insert({
      user_id: userId,
      module,
      event_type: eventType,
      title,
      description: description ?? null,
      entity_id: entityId ?? null,
      occurred_at: nowIso(),
    });
  }

  private async recordAudit(
    userId: string,
    actor: string,
    action: string,
    resourceType: string,
    resourceId?: string | null,
    metadata: Record<string, unknown> = {}
  ) {
    await this.supabase.from('audit_logs').insert({
      user_id: userId,
      actor,
      action,
      resource_type: resourceType,
      resource_id: resourceId ?? null,
      metadata,
    });
  }

  async checkSchemaReady(): Promise<{ ready: boolean; error?: string }> {
    const { error } = await this.supabase.from('profiles').select('id').limit(1);
    if (error && (error.code === 'PGRST205' || /Could not find the table/i.test(error.message))) {
      return { ready: false, error: error.message };
    }
    return { ready: true };
  }

  async ensureBootstrap(userId: string, email: string, fullName?: string) {
    const { data: existing } = await this.supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (!existing) {
      await this.supabase.from('profiles').upsert({
        id: userId,
        email,
        full_name: fullName || email.split('@')[0] || 'User',
        timezone: DEFAULT_TIMEZONE,
      });
    }
    const { data: prefs } = await this.supabase.from('user_preferences').select('id').eq('user_id', userId).maybeSingle();
    if (!prefs) {
      await this.supabase.from('user_preferences').upsert({
        user_id: userId,
        timezone: DEFAULT_TIMEZONE,
      });
    }
    await this.ensureDefaultIntegrationsAndRules(userId);
  }

  private async ensureDefaultIntegrationsAndRules(userId: string) {
    const { data: existing } = await this.supabase
      .from('integration_connections')
      .select('provider, sub_mode')
      .eq('user_id', userId);

    const existingSet = new Set((existing || []).map((c) => `${c.provider}:${c.sub_mode}`));
    const toInsert = ALL_PROVIDERS.filter((p) => !existingSet.has(`${p}:standard`)).map((provider) => ({
      user_id: userId,
      provider,
      sub_mode: 'standard',
      status: 'not_connected',
      scopes: [],
      config: {},
    }));
    if (toInsert.length > 0) {
      await this.supabase.from('integration_connections').insert(toInsert);
    }

    const { count } = await this.supabase
      .from('automation_rules')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);

    if ((count ?? 0) === 0) {
      await this.supabase.from('automation_rules').insert([
        {
          user_id: userId,
          name: 'Hackathon confirmation detector',
          trigger_source: 'gmail',
          action_type: 'suggest_hackathon',
          description: 'Detect registration confirmations & deadlines from email and propose updates.',
          requires_approval: true,
          is_enabled: true,
        },
        {
          user_id: userId,
          name: 'Unstop opportunity tracker',
          trigger_source: 'unstop',
          action_type: 'suggest_hackathon',
          description: 'Extract competitions, challenges, and internships into the Approval Inbox.',
          requires_approval: true,
          is_enabled: true,
        },
        {
          user_id: userId,
          name: 'WhatsApp share-to-task',
          trigger_source: 'whatsapp',
          action_type: 'create_task',
          description: 'Classify shared WhatsApp messages and propose tasks or deadlines for approval.',
          requires_approval: true,
          is_enabled: true,
        },
        {
          user_id: userId,
          name: 'GitHub commit activity sync',
          trigger_source: 'github',
          action_type: 'suggest_project_update',
          description: 'Log authorized repository commits and releases onto linked projects.',
          requires_approval: true,
          is_enabled: true,
        },
        {
          user_id: userId,
          name: 'Daily schedule rule check',
          trigger_source: 'daily_schedule',
          action_type: 'generate_briefing',
          description: 'Identify overdue tasks, due-soon reminders, and daily completion metrics.',
          requires_approval: true,
          is_enabled: true,
        },
      ]);
    }
  }

  // ---------- PROFILE & PREFERENCES ----------

  async getProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await this.supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error || !data) return null;
    return data as Profile;
  }

  async updateProfile(userId: string, rawPatch: z.infer<typeof profileUpdateSchema>): Promise<Profile | null> {
    const patch = profileUpdateSchema.parse(rawPatch);
    const updateData: Record<string, unknown> = { ...patch };
    if (patch.timezone) {
      updateData.timezone = resolveTimezone(patch.timezone);
      await this.supabase.from('user_preferences').update({ timezone: updateData.timezone }).eq('user_id', userId);
    }
    const { data } = await this.supabase.from('profiles').update(updateData).eq('id', userId).select().maybeSingle();
    await this.recordAudit(userId, 'user', 'profile.update', 'profile', userId);
    return (data as Profile) ?? null;
  }

  async getPreferences(userId: string): Promise<UserPreferences | null> {
    const { data, error } = await this.supabase.from('user_preferences').select('*').eq('user_id', userId).maybeSingle();
    if (error || !data) return null;
    const raw = data as Record<string, unknown>;
    return {
      ...(data as unknown as UserPreferences),
      rule_auto_extract: Boolean(raw.rule_auto_extract ?? raw.ai_auto_extract ?? true),
    };
  }

  async updatePreferences(userId: string, rawPatch: z.infer<typeof preferencesUpdateSchema>): Promise<UserPreferences | null> {
    const patch = preferencesUpdateSchema.parse(rawPatch);
    const updateData: Record<string, unknown> = { ...patch };
    if (patch.timezone) {
      updateData.timezone = resolveTimezone(patch.timezone);
      await this.supabase.from('profiles').update({ timezone: updateData.timezone }).eq('id', userId);
    }
    const { data } = await this.supabase
      .from('user_preferences')
      .update(updateData)
      .eq('user_id', userId)
      .select()
      .maybeSingle();
    return data ? (await this.getPreferences(userId)) : null;
  }

  // ---------- TASKS & PLANNER ----------

  async listTasks(userId: string): Promise<Task[]> {
    const { data } = await this.supabase
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return (data as Task[]) || [];
  }

  async getTaskById(userId: string, taskId: string): Promise<Task | null> {
    const { data } = await this.supabase.from('tasks').select('*').eq('id', taskId).eq('user_id', userId).maybeSingle();
    return (data as Task) || null;
  }

  async createTask(userId: string, raw: z.infer<typeof taskCreateSchema>): Promise<Task> {
    const input = taskCreateSchema.parse(raw);
    const completedAt = input.status === 'completed' ? nowIso() : null;
    const { data, error } = await this.supabase
      .from('tasks')
      .insert({
        user_id: userId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        status: input.status,
        category: input.category,
        due_at: input.due_at ?? null,
        reminder_at: input.reminder_at ?? null,
        is_recurring: input.is_recurring,
        recurrence_rule: input.recurrence_rule ?? null,
        time_block_start: input.time_block_start ?? null,
        time_block_end: input.time_block_end ?? null,
        estimated_minutes: input.estimated_minutes ?? null,
        progress_percentage: input.status === 'completed' ? 100 : input.progress_percentage,
        depends_on_task_id: input.depends_on_task_id ?? null,
        project_id: input.project_id ?? null,
        hackathon_id: input.hackathon_id ?? null,
        source_provider: input.source_provider ?? 'manual',
        source_reference: input.source_reference ?? null,
        completed_at: completedAt,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recordActivity(userId, 'planner', 'task.created', `Task added: ${input.title}`, null, data.id);
    return data as Task;
  }

  async updateTask(userId: string, taskId: string, rawPatch: z.infer<typeof taskUpdateSchema>): Promise<Task | null> {
    const patch = taskUpdateSchema.parse(rawPatch);
    const cur = await this.getTaskById(userId, taskId);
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

    const { data } = await this.supabase
      .from('tasks')
      .update({
        ...patch,
        completed_at: completedAt,
        progress_percentage: nextProgress,
      })
      .eq('id', taskId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();

    if (patch.status === 'completed' && cur.status !== 'completed') {
      await this.recordActivity(userId, 'planner', 'task.completed', `Completed: ${patch.title ?? cur.title}`, null, taskId);
    }
    return (data as Task) || null;
  }

  async deleteTask(userId: string, taskId: string): Promise<boolean> {
    const { data } = await this.supabase.from('tasks').delete().eq('id', taskId).eq('user_id', userId).select('id');
    return Boolean(data && data.length > 0);
  }

  async listRoutines(userId: string): Promise<Routine[]> {
    const { data: routines } = await this.supabase
      .from('routines')
      .select('*, routine_items(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return ((routines || []) as Array<Routine & { routine_items?: Routine['items'] }>).map((r) => ({
      ...r,
      items: r.routine_items || [],
    }));
  }

  async createRoutine(
    userId: string,
    input: { title: string; time_of_day?: 'morning' | 'afternoon' | 'evening' | 'custom'; items?: Array<{ title: string; duration_minutes: number }> }
  ): Promise<Routine> {
    const { data: routine, error } = await this.supabase
      .from('routines')
      .insert({
        user_id: userId,
        title: input.title.trim(),
        time_of_day: input.time_of_day || 'morning',
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    if (input.items?.length) {
      await this.supabase.from('routine_items').insert(
        input.items.map((item, idx) => ({
          user_id: userId,
          routine_id: routine.id,
          title: item.title.trim(),
          duration_minutes: item.duration_minutes || 15,
          sort_order: idx,
        }))
      );
    }
    const list = await this.listRoutines(userId);
    return list.find((r) => r.id === routine.id) || (routine as Routine);
  }

  async deleteRoutine(userId: string, routineId: string): Promise<boolean> {
    const { data } = await this.supabase.from('routines').delete().eq('id', routineId).eq('user_id', userId).select('id');
    return Boolean(data && data.length > 0);
  }

  async listCalendarEvents(userId: string): Promise<CalendarEvent[]> {
    const { data } = await this.supabase
      .from('calendar_events')
      .select('*')
      .eq('user_id', userId)
      .order('start_at', { ascending: true });
    return (data as CalendarEvent[]) || [];
  }

  async createCalendarEvent(
    userId: string,
    raw: z.infer<typeof calendarEventCreateSchema> & { provider?: CalendarEvent['provider']; source_url?: string | null }
  ): Promise<CalendarEvent> {
    const input = calendarEventCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('calendar_events')
      .insert({
        user_id: userId,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        start_at: input.start_at,
        end_at: input.end_at,
        all_day: input.all_day,
        location: input.location ?? null,
        provider: raw.provider || 'manual',
        source_url: raw.source_url ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recordActivity(userId, 'planner', 'calendar.created', `Scheduled: ${input.title}`, null, data.id);
    return data as CalendarEvent;
  }

  async deleteCalendarEvent(userId: string, eventId: string): Promise<boolean> {
    const { data } = await this.supabase.from('calendar_events').delete().eq('id', eventId).eq('user_id', userId).select('id');
    return Boolean(data && data.length > 0);
  }

  async listReminders(userId: string): Promise<Reminder[]> {
    const { data } = await this.supabase
      .from('reminders')
      .select('*')
      .eq('user_id', userId)
      .order('remind_at', { ascending: true });
    return (data as Reminder[]) || [];
  }

  async createReminder(userId: string, raw: z.infer<typeof reminderCreateSchema>): Promise<Reminder> {
    const input = reminderCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('reminders')
      .insert({
        user_id: userId,
        title: input.title,
        message: input.message ?? null,
        remind_at: input.remind_at,
        status: 'scheduled',
        channel: input.channel,
        entity_type: input.entity_type ?? null,
        entity_id: input.entity_id ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Reminder;
  }

  async updateReminderStatus(userId: string, reminderId: string, status: Reminder['status']): Promise<boolean> {
    const { data } = await this.supabase
      .from('reminders')
      .update({ status })
      .eq('id', reminderId)
      .eq('user_id', userId)
      .select('id');
    return Boolean(data && data.length > 0);
  }

  // ---------- HACKATHONS ----------

  async listHackathons(userId: string): Promise<Hackathon[]> {
    const { data } = await this.supabase
      .from('hackathons')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return (data as Hackathon[]) || [];
  }

  async getHackathonById(userId: string, hackathonId: string): Promise<Hackathon | null> {
    const { data } = await this.supabase.from('hackathons').select('*').eq('id', hackathonId).eq('user_id', userId).maybeSingle();
    return (data as Hackathon) || null;
  }

  async getHackathonDetail(userId: string, hackathonId: string) {
    const hackathon = await this.getHackathonById(userId, hackathonId);
    if (!hackathon) return null;
    const [regRes, memRes, rndRes, subRes, achRes] = await Promise.all([
      this.supabase.from('hackathon_registrations').select('*').eq('hackathon_id', hackathonId).eq('user_id', userId).maybeSingle(),
      this.supabase.from('hackathon_members').select('*').eq('hackathon_id', hackathonId).eq('user_id', userId).order('is_leader', { ascending: false }),
      this.supabase.from('hackathon_rounds').select('*').eq('hackathon_id', hackathonId).eq('user_id', userId).order('round_number', { ascending: true }),
      this.supabase.from('hackathon_submissions').select('*').eq('hackathon_id', hackathonId).eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('hackathon_achievements').select('*').eq('hackathon_id', hackathonId).eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    return {
      hackathon,
      registration: (regRes.data as HackathonRegistration) || null,
      members: (memRes.data as HackathonMember[]) || [],
      rounds: (rndRes.data as HackathonRound[]) || [],
      submissions: (subRes.data as HackathonSubmission[]) || [],
      achievements: (achRes.data as HackathonAchievement[]) || [],
    };
  }

  async createHackathon(userId: string, raw: z.infer<typeof hackathonCreateSchema>): Promise<Hackathon> {
    const input = hackathonCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('hackathons')
      .insert({
        user_id: userId,
        name: input.name,
        organizer: input.organizer,
        platform_source: input.platform_source,
        source_reference: input.source_reference ?? null,
        registration_date: input.registration_date ?? null,
        submission_deadline: input.submission_deadline ?? null,
        presentation_date: input.presentation_date ?? null,
        current_round: input.current_round ?? 'Round 1',
        status: input.status,
        problem_statement: input.problem_statement ?? null,
        project_title: input.project_title ?? null,
        team_name: input.team_name ?? null,
        event_url: input.event_url ?? null,
        result_status: input.result_status ?? null,
        notes: input.notes ?? null,
        pitch_notes: input.pitch_notes ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    const checklist = generateHackathonChecklist({
      name: input.name,
      current_round: input.current_round ?? 'Round 1',
      problem_statement: input.problem_statement ?? null,
    });
    await this.supabase.from('hackathon_rounds').insert({
      user_id: userId,
      hackathon_id: data.id,
      round_number: 1,
      title: input.current_round || 'Round 1',
      requirements: 'Initial ideation & prototype submission',
      deadline: input.submission_deadline ?? null,
      status: 'in_progress',
      checklist,
    });

    await this.recordActivity(userId, 'hackathons', 'hackathon.created', `Tracking hackathon: ${input.name}`, input.organizer, data.id);
    return data as Hackathon;
  }

  async updateHackathon(userId: string, hackathonId: string, rawPatch: z.infer<typeof hackathonUpdateSchema>): Promise<Hackathon | null> {
    const patch = hackathonUpdateSchema.parse(rawPatch);
    const { data } = await this.supabase
      .from('hackathons')
      .update(patch)
      .eq('id', hackathonId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();
    return (data as Hackathon) || null;
  }

  async deleteHackathon(userId: string, hackathonId: string): Promise<boolean> {
    const { data } = await this.supabase.from('hackathons').delete().eq('id', hackathonId).eq('user_id', userId).select('id');
    return Boolean(data && data.length > 0);
  }

  async addHackathonMember(
    userId: string,
    hackathonId: string,
    input: { member_name: string; member_email?: string | null; role?: string; is_leader?: boolean }
  ) {
    if (!(await this.getHackathonById(userId, hackathonId))) return null;
    const { data } = await this.supabase
      .from('hackathon_members')
      .insert({
        user_id: userId,
        hackathon_id: hackathonId,
        member_name: input.member_name.trim(),
        member_email: input.member_email ?? null,
        role: input.role || 'Member',
        is_leader: Boolean(input.is_leader),
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  async toggleHackathonChecklistItem(userId: string, hackathonId: string, roundId: string, itemId: string): Promise<HackathonRound | null> {
    const { data: row } = await this.supabase
      .from('hackathon_rounds')
      .select('*')
      .eq('id', roundId)
      .eq('hackathon_id', hackathonId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!row) return null;

    const list = ((row as HackathonRound).checklist || []).map((it) => (it.id === itemId ? { ...it, done: !it.done } : it));
    const { data } = await this.supabase
      .from('hackathon_rounds')
      .update({ checklist: list })
      .eq('id', roundId)
      .eq('user_id', userId)
      .select()
      .single();
    return (data as HackathonRound) || null;
  }

  async addHackathonSubmission(
    userId: string,
    hackathonId: string,
    input: { title: string; repo_url?: string | null; demo_url?: string | null; deck_url?: string | null; notes?: string | null }
  ) {
    if (!(await this.getHackathonById(userId, hackathonId))) return null;
    const { data } = await this.supabase
      .from('hackathon_submissions')
      .insert({
        user_id: userId,
        hackathon_id: hackathonId,
        title: input.title,
        repo_url: input.repo_url ?? null,
        demo_url: input.demo_url ?? null,
        deck_url: input.deck_url ?? null,
        submitted_at: nowIso(),
        checklist_completed: true,
        notes: input.notes ?? null,
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  // ---------- PROJECTS ----------

  async listProjects(userId: string): Promise<Project[]> {
    const { data } = await this.supabase
      .from('projects')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    return (data as Project[]) || [];
  }

  async getProjectById(userId: string, projectId: string): Promise<Project | null> {
    const { data } = await this.supabase.from('projects').select('*').eq('id', projectId).eq('user_id', userId).maybeSingle();
    return (data as Project) || null;
  }

  async getProjectDetail(userId: string, projectId: string) {
    const project = await this.getProjectById(userId, projectId);
    if (!project) return null;
    const [memRes, milRes, tskRes, resRes, updRes] = await Promise.all([
      this.supabase.from('project_members').select('*').eq('project_id', projectId).eq('user_id', userId),
      this.supabase.from('project_milestones').select('*').eq('project_id', projectId).eq('user_id', userId).order('sort_order', { ascending: true }),
      this.supabase.from('project_tasks').select('*').eq('project_id', projectId).eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('project_resources').select('*').eq('project_id', projectId).eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('project_updates').select('*').eq('project_id', projectId).eq('user_id', userId).order('occurred_at', { ascending: false }),
    ]);

    return {
      project,
      members: (memRes.data as ProjectMember[]) || [],
      milestones: (milRes.data as ProjectMilestone[]) || [],
      tasks: (tskRes.data as ProjectTask[]) || [],
      resources: (resRes.data as ProjectResource[]) || [],
      updates: (updRes.data as ProjectUpdate[]) || [],
    };
  }

  async createProject(userId: string, raw: z.infer<typeof projectCreateSchema>): Promise<Project> {
    const input = projectCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('projects')
      .insert({
        user_id: userId,
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        status: input.status,
        objectives: input.objectives ?? null,
        tech_stack: input.tech_stack,
        progress_percentage: input.progress_percentage,
        github_repo_url: input.github_repo_url ?? null,
        live_url: input.live_url ?? null,
        documentation_md: input.documentation_md ?? null,
        target_date: input.target_date ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recordActivity(userId, 'projects', 'project.created', `Created project: ${input.name}`, input.category, data.id);
    return data as Project;
  }

  async updateProject(userId: string, projectId: string, rawPatch: z.infer<typeof projectUpdateSchema>): Promise<Project | null> {
    const patch = projectUpdateSchema.parse(rawPatch);
    const { data } = await this.supabase
      .from('projects')
      .update(patch)
      .eq('id', projectId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();
    return (data as Project) || null;
  }

  async deleteProject(userId: string, projectId: string): Promise<boolean> {
    const { data } = await this.supabase.from('projects').delete().eq('id', projectId).eq('user_id', userId).select('id');
    return Boolean(data && data.length > 0);
  }

  private async recomputeProjectProgress(userId: string, projectId: string) {
    const [tRes, mRes] = await Promise.all([
      this.supabase.from('project_tasks').select('status').eq('project_id', projectId).eq('user_id', userId),
      this.supabase.from('project_milestones').select('is_completed').eq('project_id', projectId).eq('user_id', userId),
    ]);
    const tasks = (tRes.data || []) as Array<{ status: string }>;
    const milestones = (mRes.data || []) as Array<{ is_completed: boolean }>;
    const total = tasks.length + milestones.length;
    if (total === 0) return;
    const done = tasks.filter((t) => t.status === 'done').length + milestones.filter((m) => m.is_completed).length;
    const pct = Math.round((done / total) * 100);
    await this.supabase.from('projects').update({ progress_percentage: pct }).eq('id', projectId).eq('user_id', userId);
  }

  async addProjectTask(
    userId: string,
    projectId: string,
    input: { title: string; assignee_name?: string | null; priority?: ProjectTask['priority']; due_date?: string | null }
  ) {
    if (!(await this.getProjectById(userId, projectId))) return null;
    const { data } = await this.supabase
      .from('project_tasks')
      .insert({
        user_id: userId,
        project_id: projectId,
        title: input.title.trim(),
        assignee_name: input.assignee_name ?? null,
        priority: input.priority || 'medium',
        status: 'todo',
        due_date: input.due_date ?? null,
      })
      .select('id')
      .single();
    await this.recomputeProjectProgress(userId, projectId);
    return data?.id || null;
  }

  async updateProjectTaskStatus(userId: string, projectId: string, taskId: string, status: ProjectTask['status']): Promise<boolean> {
    const { data } = await this.supabase
      .from('project_tasks')
      .update({ status })
      .eq('id', taskId)
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .select('id');
    if (data && data.length > 0) {
      await this.recomputeProjectProgress(userId, projectId);
      return true;
    }
    return false;
  }

  async addProjectMilestone(userId: string, projectId: string, input: { title: string; due_date?: string | null }) {
    if (!(await this.getProjectById(userId, projectId))) return null;
    const { data } = await this.supabase
      .from('project_milestones')
      .insert({
        user_id: userId,
        project_id: projectId,
        title: input.title.trim(),
        due_date: input.due_date ?? null,
        is_completed: false,
      })
      .select('id')
      .single();
    await this.recomputeProjectProgress(userId, projectId);
    return data?.id || null;
  }

  async toggleProjectMilestone(userId: string, projectId: string, milestoneId: string): Promise<boolean> {
    const { data: cur } = await this.supabase
      .from('project_milestones')
      .select('is_completed')
      .eq('id', milestoneId)
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!cur) return false;
    const next = !cur.is_completed;
    await this.supabase
      .from('project_milestones')
      .update({ is_completed: next, completed_at: next ? nowIso() : null })
      .eq('id', milestoneId)
      .eq('project_id', projectId)
      .eq('user_id', userId);
    await this.recomputeProjectProgress(userId, projectId);
    return true;
  }

  async addProjectResource(
    userId: string,
    projectId: string,
    input: { title: string; resource_type?: ProjectResource['resource_type']; url?: string | null; notes?: string | null }
  ) {
    if (!(await this.getProjectById(userId, projectId))) return null;
    const { data } = await this.supabase
      .from('project_resources')
      .insert({
        user_id: userId,
        project_id: projectId,
        title: input.title.trim(),
        resource_type: input.resource_type || 'link',
        url: input.url ?? null,
        notes: input.notes ?? null,
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  async addProjectUpdate(
    userId: string,
    projectId: string,
    input: { title: string; details?: string | null; source?: ProjectUpdate['source'] }
  ) {
    if (!(await this.getProjectById(userId, projectId))) return null;
    const { data } = await this.supabase
      .from('project_updates')
      .insert({
        user_id: userId,
        project_id: projectId,
        source: input.source || 'manual',
        title: input.title.trim(),
        details: input.details ?? null,
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  // ---------- HEALTH ----------

  async getHealthOverview(userId: string) {
    const [profile, hRes, nRes, wRes, woRes, sRes] = await Promise.all([
      this.getProfile(userId),
      this.supabase.from('health_logs').select('*').eq('user_id', userId).order('logged_date', { ascending: false }).limit(30),
      this.supabase.from('nutrition_logs').select('*').eq('user_id', userId).order('logged_at', { ascending: false }).limit(40),
      this.supabase.from('water_logs').select('*').eq('user_id', userId).order('logged_at', { ascending: false }).limit(40),
      this.supabase.from('workouts').select('*').eq('user_id', userId).order('performed_at', { ascending: false }).limit(30),
      this.supabase.from('sleep_logs').select('*').eq('user_id', userId).order('sleep_end', { ascending: false }).limit(30),
    ]);

    return {
      isPrivacyLocked: profile?.health_privacy_locked ?? true,
      healthLogs: (hRes.data as HealthLog[]) || [],
      nutritionLogs: (nRes.data as NutritionLog[]) || [],
      waterLogs: (wRes.data as WaterLog[]) || [],
      workouts: (woRes.data as Workout[]) || [],
      sleepLogs: (sRes.data as SleepLog[]) || [],
    };
  }

  async createHealthEntry(userId: string, raw: z.infer<typeof healthEntrySchema>) {
    const input = healthEntrySchema.parse(raw);
    if (input.kind === 'biometrics') {
      const { data } = await this.supabase
        .from('health_logs')
        .insert({
          user_id: userId,
          logged_date: input.logged_date,
          weight_kg: input.weight_kg ?? null,
          resting_hr: input.resting_hr ?? null,
          mood_score: input.mood_score ?? null,
          energy_score: input.energy_score ?? null,
          notes: input.notes ?? null,
        })
        .select('id')
        .single();
      return { id: data?.id };
    }
    if (input.kind === 'workout') {
      const { data } = await this.supabase
        .from('workouts')
        .insert({
          user_id: userId,
          title: input.title,
          workout_type: input.workout_type,
          duration_minutes: input.duration_minutes,
          calories_burned: input.calories_burned ?? null,
          intensity: input.intensity,
          performed_at: input.performed_at || nowIso(),
          notes: input.notes ?? null,
        })
        .select('id')
        .single();
      await this.recordActivity(userId, 'health', 'workout.logged', `Workout: ${input.title} (${input.duration_minutes} min)`, null, data?.id);
      return { id: data?.id };
    }
    if (input.kind === 'nutrition') {
      const { data } = await this.supabase
        .from('nutrition_logs')
        .insert({
          user_id: userId,
          meal_type: input.meal_type,
          food_name: input.food_name,
          calories: input.calories,
          protein_g: input.protein_g,
          carbs_g: input.carbs_g,
          fat_g: input.fat_g,
          logged_at: input.logged_at || nowIso(),
        })
        .select('id')
        .single();
      return { id: data?.id };
    }
    if (input.kind === 'water') {
      const { data } = await this.supabase
        .from('water_logs')
        .insert({
          user_id: userId,
          amount_ml: input.amount_ml,
          logged_at: input.logged_at || nowIso(),
        })
        .select('id')
        .single();
      return { id: data?.id };
    }
    const { data } = await this.supabase
      .from('sleep_logs')
      .insert({
        user_id: userId,
        sleep_start: input.sleep_start,
        sleep_end: input.sleep_end,
        duration_hours: input.duration_hours,
        quality_score: input.quality_score ?? null,
        notes: input.notes ?? null,
      })
      .select('id')
      .single();
    return { id: data?.id };
  }

  // ---------- EDUCATION ----------

  async getEducationOverview(userId: string) {
    const [subRes, sesRes, exRes, lrRes, certRes] = await Promise.all([
      this.supabase.from('subjects').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('study_sessions').select('*').eq('user_id', userId).order('studied_at', { ascending: false }).limit(60),
      this.supabase.from('examinations').select('*').eq('user_id', userId).order('exam_date', { ascending: true }),
      this.supabase.from('learning_resources').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('certifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    return {
      subjects: (subRes.data as Subject[]) || [],
      studySessions: (sesRes.data as StudySession[]) || [],
      examinations: (exRes.data as Examination[]) || [],
      learningResources: (lrRes.data as LearningResource[]) || [],
      certifications: (certRes.data as Certification[]) || [],
    };
  }

  async createSubject(userId: string, raw: z.infer<typeof subjectCreateSchema>): Promise<Subject> {
    const input = subjectCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('subjects')
      .insert({
        user_id: userId,
        name: input.name,
        code: input.code ?? null,
        instructor: input.instructor ?? null,
        semester: input.semester ?? null,
        target_hours_weekly: input.target_hours_weekly,
        progress_percentage: input.progress_percentage,
        schedule_summary: input.schedule_summary ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Subject;
  }

  async createStudySession(userId: string, raw: z.infer<typeof studySessionCreateSchema>): Promise<StudySession> {
    const input = studySessionCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('study_sessions')
      .insert({
        user_id: userId,
        subject_id: input.subject_id ?? null,
        topic: input.topic,
        duration_minutes: input.duration_minutes,
        session_type: input.session_type,
        focus_rating: input.focus_rating ?? null,
        notes: input.notes ?? null,
        studied_at: input.studied_at || nowIso(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recordActivity(userId, 'education', 'study.logged', `Studied: ${input.topic} (${input.duration_minutes}m)`, null, data.id);
    return data as StudySession;
  }

  async createExamination(userId: string, raw: z.infer<typeof examinationCreateSchema>): Promise<Examination> {
    const input = examinationCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('examinations')
      .insert({
        user_id: userId,
        subject_id: input.subject_id ?? null,
        title: input.title,
        exam_type: input.exam_type,
        exam_date: input.exam_date,
        location: input.location ?? null,
        syllabus: input.syllabus ?? null,
        status: input.status,
        max_score: input.max_score ?? null,
        obtained_score: input.obtained_score ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Examination;
  }

  async createCertification(userId: string, input: { title: string; issuer: string; credential_url?: string | null; issued_date?: string | null }) {
    const { data } = await this.supabase
      .from('certifications')
      .insert({
        user_id: userId,
        title: input.title.trim(),
        issuer: input.issuer.trim(),
        credential_url: input.credential_url ?? null,
        issued_date: input.issued_date ?? null,
        status: 'earned',
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  // ---------- CAREER ----------

  async getCareerOverview(userId: string) {
    const [appRes, achRes] = await Promise.all([
      this.supabase.from('job_applications').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
      this.supabase.from('career_achievements').select('*').eq('user_id', userId).order('achieved_date', { ascending: false }),
    ]);
    return {
      applications: (appRes.data as JobApplication[]) || [],
      achievements: (achRes.data as CareerAchievement[]) || [],
    };
  }

  async createJobApplication(userId: string, raw: z.infer<typeof jobApplicationCreateSchema>): Promise<JobApplication> {
    const input = jobApplicationCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('job_applications')
      .insert({
        user_id: userId,
        company: input.company,
        role_title: input.role_title,
        opportunity_type: input.opportunity_type,
        status: input.status,
        source: input.source,
        source_reference: input.source_reference ?? null,
        application_url: input.application_url ?? null,
        applied_date: input.applied_date ?? null,
        assessment_deadline: input.assessment_deadline ?? null,
        interview_at: input.interview_at ?? null,
        resume_version: input.resume_version ?? null,
        compensation: input.compensation ?? null,
        location: input.location ?? null,
        notes: input.notes ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await this.recordActivity(userId, 'career', 'job.added', `Career: ${input.company} — ${input.role_title}`, input.status, data.id);
    return data as JobApplication;
  }

  async updateJobApplicationStatus(userId: string, id: string, status: JobApplication['status']): Promise<boolean> {
    const { data } = await this.supabase
      .from('job_applications')
      .update({ status })
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    return Boolean(data && data.length > 0);
  }

  // ---------- FINANCE ----------

  async getFinanceOverview(userId: string) {
    const [txRes, budRes, savRes, subRes] = await Promise.all([
      this.supabase.from('transactions').select('*').eq('user_id', userId).order('occurred_at', { ascending: false }).limit(100),
      this.supabase.from('budgets').select('*').eq('user_id', userId).order('month_key', { ascending: false }),
      this.supabase.from('savings_goals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('subscriptions').select('*').eq('user_id', userId).order('next_renewal_date', { ascending: true }),
    ]);

    return {
      transactions: (txRes.data as Transaction[]) || [],
      budgets: (budRes.data as Budget[]) || [],
      savingsGoals: (savRes.data as SavingsGoal[]) || [],
      subscriptions: (subRes.data as Subscription[]) || [],
    };
  }

  async createTransaction(userId: string, raw: z.infer<typeof transactionCreateSchema>): Promise<Transaction> {
    const input = transactionCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('transactions')
      .insert({
        user_id: userId,
        tx_type: input.tx_type,
        category: input.category,
        amount: input.amount,
        currency: input.currency,
        description: input.description,
        merchant: input.merchant ?? null,
        occurred_at: input.occurred_at || nowIso(),
        source: 'manual',
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Transaction;
  }

  async upsertBudget(userId: string, raw: z.infer<typeof budgetUpsertSchema>): Promise<Budget> {
    const input = budgetUpsertSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('budgets')
      .upsert(
        {
          user_id: userId,
          category: input.category,
          month_key: input.month_key,
          monthly_limit: input.monthly_limit,
          currency: input.currency,
        },
        { onConflict: 'user_id,category,month_key' }
      )
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Budget;
  }

  async createSavingsGoal(userId: string, input: { title: string; target_amount: number; current_amount?: number; target_date?: string | null }) {
    const { data } = await this.supabase
      .from('savings_goals')
      .insert({
        user_id: userId,
        title: input.title.trim(),
        target_amount: input.target_amount,
        current_amount: input.current_amount || 0,
        target_date: input.target_date ?? null,
        status: 'active',
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  async createSubscription(
    userId: string,
    input: { name: string; category?: string; amount: number; billing_cycle?: Subscription['billing_cycle']; next_renewal_date: string }
  ) {
    const { data } = await this.supabase
      .from('subscriptions')
      .insert({
        user_id: userId,
        name: input.name.trim(),
        category: input.category || 'Software',
        amount: input.amount,
        billing_cycle: input.billing_cycle || 'monthly',
        next_renewal_date: input.next_renewal_date,
        is_active: true,
      })
      .select('id')
      .single();
    return data?.id || null;
  }

  // ---------- GOALS & HABITS ----------

  async getGoalsAndHabits(userId: string) {
    const [gRes, hRes, hlRes] = await Promise.all([
      this.supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('habits').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('habit_logs').select('*').eq('user_id', userId).order('log_date', { ascending: false }).limit(200),
    ]);
    return {
      goals: (gRes.data as Goal[]) || [],
      habits: (hRes.data as Habit[]) || [],
      habitLogs: (hlRes.data as HabitLog[]) || [],
    };
  }

  async createGoal(userId: string, raw: z.infer<typeof goalCreateSchema>): Promise<Goal> {
    const input = goalCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('goals')
      .insert({
        user_id: userId,
        title: input.title,
        description: input.description ?? null,
        horizon: input.horizon,
        category: input.category,
        target_value: input.target_value,
        current_value: input.current_value,
        unit: input.unit,
        target_date: input.target_date ?? null,
        status: 'active',
        milestones: [],
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Goal;
  }

  async updateGoalProgress(userId: string, goalId: string, currentValue: number): Promise<Goal | null> {
    const { data: goal } = await this.supabase.from('goals').select('*').eq('id', goalId).eq('user_id', userId).maybeSingle();
    if (!goal) return null;
    const status = currentValue >= (goal as Goal).target_value ? 'completed' : 'active';
    const { data } = await this.supabase
      .from('goals')
      .update({ current_value: Math.max(0, currentValue), status })
      .eq('id', goalId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();
    return (data as Goal) || null;
  }

  async createHabit(userId: string, raw: z.infer<typeof habitCreateSchema>): Promise<Habit> {
    const input = habitCreateSchema.parse(raw);
    const { data, error } = await this.supabase
      .from('habits')
      .insert({
        user_id: userId,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        frequency: input.frequency,
        target_count: input.target_count,
        current_streak: 0,
        best_streak: 0,
        is_active: true,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Habit;
  }

  async logHabitForDate(userId: string, habitId: string, logDate?: string): Promise<Habit | null> {
    const profile = await this.getProfile(userId);
    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const dateKey = logDate || getUserDateKey(new Date(), tz);
    const { data: habitRow } = await this.supabase.from('habits').select('*').eq('id', habitId).eq('user_id', userId).maybeSingle();
    if (!habitRow) return null;
    const habit = habitRow as Habit;

    const { data: existing } = await this.supabase
      .from('habit_logs')
      .select('id, completed_count')
      .eq('habit_id', habitId)
      .eq('log_date', dateKey)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      const next = existing.completed_count > 0 ? 0 : habit.target_count;
      await this.supabase.from('habit_logs').update({ completed_count: next }).eq('id', existing.id);
    } else {
      await this.supabase.from('habit_logs').insert({
        user_id: userId,
        habit_id: habitId,
        log_date: dateKey,
        completed_count: habit.target_count,
      });
    }

    const { data: logs } = await this.supabase.from('habit_logs').select('*').eq('habit_id', habitId).eq('user_id', userId);
    const streak = computeHabitStreak((logs as HabitLog[]) || [], getUserDateKey(new Date(), tz));
    const { data: updated } = await this.supabase
      .from('habits')
      .update({
        current_streak: streak.currentStreak,
        best_streak: Math.max(habit.best_streak, streak.bestStreak),
      })
      .eq('id', habitId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();
    return (updated as Habit) || null;
  }

  // ---------- INTEGRATIONS & INBOX ----------

  async listIntegrations(userId: string) {
    await this.ensureDefaultIntegrationsAndRules(userId);
    const [connRes, logRes, ruleRes, runRes] = await Promise.all([
      this.supabase
        .from('integration_connections')
        .select('id, user_id, provider, sub_mode, status, account_email, account_name, external_account_id, scopes, last_synced_at, last_error, config, created_at, updated_at')
        .eq('user_id', userId)
        .order('provider', { ascending: true }),
      this.supabase.from('integration_sync_logs').select('*').eq('user_id', userId).order('started_at', { ascending: false }).limit(30),
      this.supabase.from('automation_rules').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
      this.supabase.from('automation_runs').select('*').eq('user_id', userId).order('executed_at', { ascending: false }).limit(30),
    ]);

    return {
      connections: (connRes.data as IntegrationConnection[]) || [],
      syncLogs: (logRes.data as IntegrationSyncLog[]) || [],
      rules: (ruleRes.data as AutomationRule[]) || [],
      runs: (runRes.data as AutomationRun[]) || [],
    };
  }

  async saveVerifiedIntegrationTokens(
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
  ): Promise<IntegrationConnection | null> {
    await this.ensureDefaultIntegrationsAndRules(userId);
    const subMode = params.subMode || 'standard';
    const { data, error } = await this.supabase
      .from('integration_connections')
      .upsert(
        {
          user_id: userId,
          provider: params.provider,
          sub_mode: subMode,
          status: 'connected',
          account_email: params.accountEmail ?? null,
          account_name: params.accountName ?? null,
          external_account_id: params.externalAccountId ?? null,
          encrypted_access_token: encryptSecret(params.accessToken),
          encrypted_refresh_token: params.refreshToken ? encryptSecret(params.refreshToken) : null,
          token_expires_at: params.expiresAt ?? null,
          scopes: params.scopes,
          last_error: null,
        },
        { onConflict: 'user_id,provider,sub_mode' }
      )
      .select('id, user_id, provider, sub_mode, status, account_email, account_name, external_account_id, scopes, last_synced_at, last_error, config, created_at, updated_at')
      .maybeSingle();
    if (error) throw new Error(`Failed to persist verified ${params.provider} connection: ${error.message}`);
    await this.recordAudit(userId, 'user', 'integration.connected', 'integration', params.provider, { scopes: params.scopes });
    return (data as IntegrationConnection) || null;
  }

  async recordIntegrationError(
    userId: string,
    provider: IntegrationProvider,
    errorMessage: string,
    status: IntegrationConnection['status'] = 'failed'
  ) {
    await this.ensureDefaultIntegrationsAndRules(userId);
    const now = nowIso();
    await this.supabase
      .from('integration_connections')
      .update({ status, last_error: errorMessage })
      .eq('user_id', userId)
      .eq('provider', provider)
      .eq('sub_mode', 'standard');
    await this.supabase.from('integration_sync_logs').insert({
      user_id: userId,
      provider,
      status: 'failed',
      error_message: errorMessage,
      started_at: now,
      completed_at: now,
    });
  }

  async syncGmailNotifications(
    userId: string,
    options?: { fetchImpl?: typeof fetch; maxMessages?: number; rescan?: boolean }
  ): Promise<GmailSyncResult> {
    await this.ensureDefaultIntegrationsAndRules(userId);
    return executeGmailSyncWithAdapter(
      {
        getGmailConnection: async () => {
          const { data } = await this.supabase
            .from('integration_connections')
            .select('id, status, encrypted_access_token, encrypted_refresh_token, token_expires_at, config')
            .eq('user_id', userId)
            .eq('provider', 'gmail')
            .eq('sub_mode', 'standard')
            .maybeSingle();
          return (data as StoredIntegrationSecretRow) || null;
        },
        getHistoryCursor: async (connectionId) => {
          const { data } = await this.supabase
            .from('sync_cursors')
            .select('cursor_value')
            .eq('connection_id', connectionId)
            .eq('cursor_key', 'gmail_history_id')
            .maybeSingle();
          return (data as { cursor_value?: string } | null)?.cursor_value ?? null;
        },
        updateAccessToken: async (connectionId, accessToken, expiresAt) => {
          await this.supabase
            .from('integration_connections')
            .update({ encrypted_access_token: encryptSecret(accessToken), token_expires_at: expiresAt })
            .eq('id', connectionId)
            .eq('user_id', userId);
        },
        markPermissionExpired: async (message) => {
          await this.recordIntegrationError(userId, 'gmail', message, 'permission_expired');
        },
        recordSyncFailure: async (message) => {
          const { data } = await this.supabase
            .from('integration_connections')
            .select('status')
            .eq('user_id', userId)
            .eq('provider', 'gmail')
            .eq('sub_mode', 'standard')
            .maybeSingle();
          const nextStatus = (data as { status?: string } | null)?.status === 'not_connected' ? 'not_connected' : 'failed';
          await this.recordIntegrationError(userId, 'gmail', message, nextStatus);
        },
        ingestMessage: async (item) => this.ingestExternalMessage(userId, item),
        finalizeSyncSuccess: async ({ connectionId, nextHistoryId, itemsFetched, itemsCreated, duplicatesSkipped, conflictsFlagged, startedAt }) => {
          const completedAt = nowIso();
          if (nextHistoryId) {
            await this.supabase.from('sync_cursors').upsert(
              {
                user_id: userId,
                connection_id: connectionId,
                cursor_key: 'gmail_history_id',
                cursor_value: nextHistoryId,
                updated_at: completedAt,
              },
              { onConflict: 'connection_id,cursor_key' }
            );
          }
          await this.supabase
            .from('integration_connections')
            .update({ last_synced_at: completedAt, last_error: null, status: 'connected' })
            .eq('id', connectionId)
            .eq('user_id', userId);
          await this.supabase.from('integration_sync_logs').insert({
            user_id: userId,
            connection_id: connectionId,
            provider: 'gmail',
            status: conflictsFlagged > 0 ? 'partial' : 'succeeded',
            items_fetched: itemsFetched,
            items_created: itemsCreated,
            duplicates_skipped: duplicatesSkipped,
            conflicts_flagged: conflictsFlagged,
            started_at: startedAt,
            completed_at: completedAt,
          });
          if (itemsCreated > 0) {
            await this.recordActivity(userId, 'inbox', 'gmail.synced', `Synced ${itemsCreated} Gmail notification email(s)`);
          }
          await this.recordAudit(userId, 'user', 'integration.synced', 'integration', 'gmail', {
            itemsFetched,
            itemsCreated,
            duplicatesSkipped,
          });
        },
      },
      options
    );
  }

  async disconnectIntegration(userId: string, provider: IntegrationProvider): Promise<boolean> {
    const { data } = await this.supabase
      .from('integration_connections')
      .update({
        status: 'disconnected',
        encrypted_access_token: null,
        encrypted_refresh_token: null,
        token_expires_at: null,
        scopes: [],
        last_error: null,
      })
      .eq('user_id', userId)
      .eq('provider', provider)
      .select('id');
    await this.recordAudit(userId, 'user', 'integration.disconnected', 'integration', provider);
    return Boolean(data && data.length > 0);
  }

  async updateGmailTrackingConfig(
    userId: string,
    params: { trackedSenders: string[]; trackAllRecent: boolean }
  ): Promise<IntegrationConnection | null> {
    await this.ensureDefaultIntegrationsAndRules(userId);
    const cleaned = [
      ...new Set(
        params.trackedSenders
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s.length >= 3 && s.length <= 140)
          .slice(0, 30)
      ),
    ];
    const { data: existing } = await this.supabase
      .from('integration_connections')
      .select('config')
      .eq('user_id', userId)
      .eq('provider', 'gmail')
      .eq('sub_mode', 'standard')
      .maybeSingle();
    const prevConfig = (existing?.config as Record<string, unknown> | null) || {};
    const nextConfig = {
      ...prevConfig,
      tracked_senders: cleaned,
      track_all_recent: Boolean(params.trackAllRecent),
    };
    const { data } = await this.supabase
      .from('integration_connections')
      .update({ config: nextConfig })
      .eq('user_id', userId)
      .eq('provider', 'gmail')
      .eq('sub_mode', 'standard')
      .select('id, user_id, provider, sub_mode, status, account_email, account_name, external_account_id, scopes, last_synced_at, last_error, config, created_at, updated_at')
      .maybeSingle();
    return (data as IntegrationConnection) || null;
  }

  async toggleAutomationRule(userId: string, ruleId: string, enabled: boolean): Promise<boolean> {
    const { data } = await this.supabase
      .from('automation_rules')
      .update({ is_enabled: enabled })
      .eq('id', ruleId)
      .eq('user_id', userId)
      .select('id');
    return Boolean(data && data.length > 0);
  }

  async listInbox(userId: string, filter?: InboxCategory | 'all') {
    const [msgRes, appRes, oppRes] = await Promise.all([
      this.supabase.from('imported_messages').select('*').eq('user_id', userId).order('received_at', { ascending: false }),
      this.supabase.from('automation_approvals').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
      this.supabase.from('extracted_opportunities').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ]);

    const allMsgs = ((msgRes.data || []) as Array<Record<string, unknown>>).map((m) => ({
      ...(m as unknown as ImportedMessage),
      extracted_summary: (m.extracted_summary as string) ?? (m.ai_summary as string) ?? null,
    }));

    const messages =
      !filter || filter === 'all'
        ? allMsgs
        : filter === 'important'
          ? allMsgs.filter((m) => m.is_important || m.category === 'important' || m.conflict_detected)
          : allMsgs.filter((m) => m.category === filter);

    return {
      messages,
      approvals: (appRes.data as AutomationApproval[]) || [],
      opportunities: (oppRes.data as ExtractedOpportunity[]) || [],
    };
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
    const externalId =
      input.external_id ||
      `${input.provider}-${computeMessageDedupHash({
        provider: input.provider,
        sender: input.sender_name,
        subject: cleanSubject,
        receivedDateIso: receivedAt,
      }).slice(0, 16)}`;

    const dedupHash = computeMessageDedupHash({
      provider: input.provider,
      sender: input.sender_name,
      subject: cleanSubject,
      receivedDateIso: receivedAt,
    });

    const [{ data: dupHash }, { data: dupExt }] = await Promise.all([
      this.supabase.from('imported_messages').select('id').eq('user_id', userId).eq('dedup_hash', dedupHash).maybeSingle(),
      this.supabase
        .from('imported_messages')
        .select('id')
        .eq('user_id', userId)
        .eq('provider', input.provider)
        .eq('external_id', externalId)
        .maybeSingle(),
    ]);

    if (dupHash || dupExt) return { duplicate: true, conflictDetected: false };

    const intel = extractStructuredMessageData({
      provider: input.provider,
      senderName: input.sender_name,
      senderHandle: input.sender_handle,
      subject: cleanSubject,
      bodyText: cleanBody,
      sourceUrl: input.source_url,
    });

    const [hackathons, tasks, career] = await Promise.all([
      this.listHackathons(userId),
      this.listTasks(userId),
      this.getCareerOverview(userId),
    ]);

    const conflict = detectDeadlineConflict({
      incomingTitle: intel.eventName,
      incomingDeadlineIso: intel.deadlineAt,
      existingHackathons: hackathons,
      existingTasks: tasks,
      existingJobs: career.applications,
    });

    const isImportant =
      intel.category === 'hackathons' ||
      intel.category === 'career' ||
      intel.category === 'deadlines' ||
      conflict.hasConflict;

    const { data: msgData, error: msgErr } = await this.supabase
      .from('imported_messages')
      .insert({
        user_id: userId,
        provider: input.provider,
        external_id: externalId,
        dedup_hash: dedupHash,
        sender_name: input.sender_name,
        sender_handle: input.sender_handle ?? null,
        subject: cleanSubject,
        body_preview: cleanBody.slice(0, 280),
        raw_excerpt: cleanBody.slice(0, 2000),
        received_at: receivedAt,
        category: intel.category,
        extracted_summary: intel.extractedSummary,
        confidence_score: intel.confidenceScore,
        is_read: false,
        is_important: isImportant,
        triage_status: 'pending',
        conflict_detected: conflict.hasConflict,
        conflict_details: conflict.hasConflict ? conflict : null,
        source_url: input.source_url ?? intel.eventLink,
      })
      .select()
      .single();
    if (msgErr) throw new Error(msgErr.message);

    if (intel.opportunityType) {
      const oppHash = computeOpportunityDedupHash(intel.eventName, intel.organization);
      await this.supabase
        .from('extracted_opportunities')
        .upsert(
          {
            user_id: userId,
            message_id: msgData.id,
            opportunity_type: intel.opportunityType,
            title: intel.eventName,
            organization: intel.organization,
            source_type: intel.sourceType,
            deadline_at: intel.deadlineAt,
            event_url: intel.eventLink,
            submission_url: intel.submissionLink,
            dedup_hash: oppHash,
            status: 'suggested',
          },
          { onConflict: 'user_id,dedup_hash', ignoreDuplicates: true }
        );
    }

    const { data: approvalData } = await this.supabase
      .from('automation_approvals')
      .insert({
        user_id: userId,
        message_id: msgData.id,
        action_type: intel.suggestedActionType,
        title: intel.eventName,
        summary: intel.extractedSummary,
        proposed_payload: intel.proposedPayload,
        conflict_warning: conflict.hasConflict ? conflict.message ?? 'Date conflict detected' : null,
        confidence_score: intel.confidenceScore,
        status: 'pending',
      })
      .select()
      .single();

    await this.supabase.from('automation_runs').insert({
      user_id: userId,
      trigger_source: input.provider,
      status: 'pending_approval',
      input_summary: cleanSubject,
      result_summary: `Queued ${intel.suggestedActionType} for approval`,
    });

    return {
      duplicate: false,
      message: msgData as ImportedMessage,
      approval: approvalData as AutomationApproval,
      conflictDetected: conflict.hasConflict,
    };
  }

  async decideApproval(userId: string, approvalId: string, rawDecision: z.infer<typeof approvalDecisionSchema>) {
    const decision = approvalDecisionSchema.parse(rawDecision);
    const { data: existingRow } = await this.supabase
      .from('automation_approvals')
      .select('*')
      .eq('id', approvalId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!existingRow) return null;
    const existing = existingRow as AutomationApproval;
    const now = nowIso();

    if (decision.decision === 'reject') {
      const { data: updated } = await this.supabase
        .from('automation_approvals')
        .update({ status: 'rejected', reviewed_at: now })
        .eq('id', approvalId)
        .eq('user_id', userId)
        .select()
        .single();
      if (existing.message_id) {
        await this.supabase
          .from('imported_messages')
          .update({ triage_status: 'rejected', is_read: true })
          .eq('id', existing.message_id)
          .eq('user_id', userId);
      }
      return { approval: updated as AutomationApproval, createdEntityId: null, createdEntityType: null };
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
      const t = await this.createTask(userId, {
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
      const r = await this.createReminder(userId, {
        title,
        message: existing.summary,
        remind_at: deadlineAt || new Date(Date.now() + 3600000 * 4).toISOString(),
        channel: 'in_app',
      });
      createdEntityId = r.id;
      createdEntityType = 'reminder';
    } else if (actionType === 'add_hackathon') {
      const h = await this.createHackathon(userId, {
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
      const j = await this.createJobApplication(userId, {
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
      const ev = await this.createCalendarEvent(userId, {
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
      const projects = await this.listProjects(userId);
      if (projects[0]) {
        createdEntityId = await this.addProjectUpdate(userId, projects[0].id, {
          title,
          details: existing.summary,
          source: 'inbox_approval',
        });
        createdEntityType = 'project_update';
      } else {
        const t = await this.createTask(userId, {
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
    const { data: updatedApproval } = await this.supabase
      .from('automation_approvals')
      .update({
        status: nextStatus,
        action_type: actionType,
        proposed_payload: payload,
        reviewed_at: now,
        created_entity_type: createdEntityType,
        created_entity_id: createdEntityId,
      })
      .eq('id', approvalId)
      .eq('user_id', userId)
      .select()
      .single();

    if (existing.message_id) {
      await this.supabase
        .from('imported_messages')
        .update({ triage_status: nextStatus, is_read: true })
        .eq('id', existing.message_id)
        .eq('user_id', userId);
    }
    await this.recordAudit(userId, 'user', 'automation.approved', createdEntityType || 'approval', createdEntityId || approvalId);
    return {
      approval: updatedApproval as AutomationApproval,
      createdEntityId,
      createdEntityType,
    };
  }

  // ---------- RULE AUTOMATION & ICS CALENDAR ----------

  async importIcsEvents(userId: string, icsText: string): Promise<{ created: number; skipped: number }> {
    const parsed = parseIcsCalendarEvents(icsText);
    const existing = await this.listCalendarEvents(userId);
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
      await this.supabase.from('calendar_events').insert({
        user_id: userId,
        title: ev.title,
        description: ev.description,
        category: 'Imported',
        start_at: ev.start_at,
        end_at: ev.end_at,
        all_day: false,
        location: ev.location,
        provider: 'manual',
        external_event_id: ev.uid,
      });
      created += 1;
    }
    if (created > 0) {
      await this.recordActivity(userId, 'planner', 'calendar.ics_import', `Imported ${created} ICS calendar event(s)`);
    }
    return { created, skipped };
  }

  async exportIcsEvents(userId: string): Promise<string> {
    return exportCalendarEventsToIcs(await this.listCalendarEvents(userId));
  }

  async runRuleBasedAutomation(userId: string): Promise<{
    report: RuleAutomationReport;
    createdRemindersCount: number;
    updatedProjectsCount: number;
  }> {
    const [profile, tasks, calendarEvents, hackathons, rndRes, projects, milRes, edu, gh, fin, inbox, existingReminders] =
      await Promise.all([
        this.getProfile(userId),
        this.listTasks(userId),
        this.listCalendarEvents(userId),
        this.listHackathons(userId),
        this.supabase.from('hackathon_rounds').select('*').eq('user_id', userId),
        this.listProjects(userId),
        this.supabase.from('project_milestones').select('*').eq('user_id', userId),
        this.getEducationOverview(userId),
        this.getGoalsAndHabits(userId),
        this.getFinanceOverview(userId),
        this.listInbox(userId),
        this.listReminders(userId),
      ]);

    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const pendingApprovalsCount = inbox.approvals.filter((a) => a.status === 'pending').length;

    const report = runRuleBasedAutomationSuite({
      timezone: tz,
      tasks,
      calendarEvents,
      hackathons,
      hackathonRounds: (rndRes.data as HackathonRound[]) || [],
      projects,
      projectMilestones: (milRes.data as ProjectMilestone[]) || [],
      studySessions: edu.studySessions,
      goals: gh.goals,
      habits: gh.habits,
      habitLogs: gh.habitLogs,
      transactions: fin.transactions,
      pendingApprovalsCount,
    });

    let createdRemindersCount = 0;
    for (const dt of report.dueSoonTasks) {
      const exists = existingReminders.some((r) => r.entity_type === 'task' && r.entity_id === dt.id && r.status === 'scheduled');
      if (!exists) {
        await this.createReminder(userId, {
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

    let updatedProjectsCount = 0;
    for (const cp of report.completableProjects) {
      const updated = await this.updateProject(userId, cp.projectId, { status: 'completed' });
      if (updated) {
        await this.addProjectUpdate(userId, cp.projectId, {
          title: 'Project automatically marked Completed (100% progress)',
          source: 'manual',
        });
        updatedProjectsCount += 1;
      }
    }

    await this.supabase.from('automation_runs').insert({
      user_id: userId,
      trigger_source: 'daily_schedule',
      status: 'executed',
      input_summary: 'Rule-based automation check',
      result_summary: `${report.overdueTasks.length} overdue tasks, ${createdRemindersCount} reminders created, ${updatedProjectsCount} projects completed`,
    });

    return { report, createdRemindersCount, updatedProjectsCount };
  }

  // ---------- DASHBOARD SNAPSHOT ----------

  async getDashboardSnapshot(userId: string): Promise<DashboardSnapshot> {
    const [
      profile,
      preferences,
      tasks,
      calendarEvents,
      hackathons,
      rndRes,
      projects,
      milRes,
      gh,
      edu,
      career,
      health,
      fin,
      inbox,
      reminders,
      actRes,
    ] = await Promise.all([
      this.getProfile(userId),
      this.getPreferences(userId),
      this.listTasks(userId),
      this.listCalendarEvents(userId),
      this.listHackathons(userId),
      this.supabase.from('hackathon_rounds').select('*').eq('user_id', userId),
      this.listProjects(userId),
      this.supabase.from('project_milestones').select('*').eq('user_id', userId),
      this.getGoalsAndHabits(userId),
      this.getEducationOverview(userId),
      this.getCareerOverview(userId),
      this.getHealthOverview(userId),
      this.getFinanceOverview(userId),
      this.listInbox(userId),
      this.listReminders(userId),
      this.supabase.from('activity_events').select('*').eq('user_id', userId).order('occurred_at', { ascending: false }).limit(8),
    ]);

    const tz = profile?.timezone || DEFAULT_TIMEZONE;
    const todayKey = getUserDateKey(new Date(), tz);
    const tasksCompletedToday = tasks.filter((t) => t.status === 'completed' && t.completed_at && getUserDateKey(t.completed_at, tz) === todayKey).length;
    const tasksPendingList = tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress');
    const overdueTasksCount = tasksPendingList.filter((t) => t.due_at && Date.parse(t.due_at) < Date.now()).length;
    const dailyDenom = tasksCompletedToday + tasksPendingList.length;
    const dailyCompletionRatePct = dailyDenom > 0 ? Math.round((tasksCompletedToday / dailyDenom) * 100) : 0;

    const todaySchedule = calendarEvents.filter((e) => getUserDateKey(e.start_at, tz) === todayKey);
    const activeHackathons = hackathons.filter((h) => !['completed', 'rejected'].includes(h.status));
    const activeProjects = projects.filter((p) => !['completed', 'archived'].includes(p.status));

    const activeHabits = gh.habits.filter((h) => h.is_active);
    const habitsCompletedToday = activeHabits.filter((h) =>
      gh.habitLogs.some((l) => l.habit_id === h.id && l.log_date === todayKey && l.completed_count > 0)
    ).length;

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

    const isLocked = profile?.health_privacy_locked ?? true;
    const todayWaterMl = isLocked
      ? 0
      : health.waterLogs
          .filter((w) => getUserDateKey(w.logged_at, tz) === todayKey)
          .reduce((acc, w) => acc + w.amount_ml, 0);
    const workoutsThisWeek = isLocked
      ? 0
      : health.workouts.filter((w) => Date.parse(w.performed_at) >= Date.now() - 7 * 86400000).length;

    const pendingApprovals = inbox.approvals.filter((a) => a.status === 'pending');
    const ruleSuite = runRuleBasedAutomationSuite({
      timezone: tz,
      tasks,
      calendarEvents,
      hackathons,
      hackathonRounds: (rndRes.data as HackathonRound[]) || [],
      projects,
      projectMilestones: (milRes.data as ProjectMilestone[]) || [],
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
      recentActivities: (actRes.data as ActivityEvent[]) || [],
      alerts,
      pendingApprovalsCount: pendingApprovals.length,
      upcomingReminders: reminders.filter((r) => r.status === 'scheduled').slice(0, 6),
      overdueTasksCount,
      dailyCompletionRatePct,
    };
  }

  // ---------- GLOBAL SEARCH, EXPORT & DELETION ----------

  async globalSearch(userId: string, query: string) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const [tasks, hackathons, projects, inbox, career] = await Promise.all([
      this.listTasks(userId),
      this.listHackathons(userId),
      this.listProjects(userId),
      this.listInbox(userId),
      this.getCareerOverview(userId),
    ]);

    const results: Array<{ module: string; id: string; title: string; subtitle: string; href: string }> = [];
    for (const t of tasks) {
      if (t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)) {
        results.push({ module: 'Planner', id: t.id, title: t.title, subtitle: `${t.priority} · ${t.status}`, href: '/planner' });
      }
    }
    for (const h of hackathons) {
      if (h.name.toLowerCase().includes(q) || h.organizer.toLowerCase().includes(q)) {
        results.push({ module: 'Hackathons', id: h.id, title: h.name, subtitle: `${h.organizer} · ${h.status}`, href: `/hackathons/${h.id}` });
      }
    }
    for (const p of projects) {
      if (p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)) {
        results.push({ module: 'Projects', id: p.id, title: p.name, subtitle: `${p.status} · ${p.progress_percentage}%`, href: `/projects/${p.id}` });
      }
    }
    for (const m of inbox.messages) {
      if (m.subject.toLowerCase().includes(q) || m.sender_name.toLowerCase().includes(q)) {
        results.push({ module: 'Inbox', id: m.id, title: m.subject, subtitle: `${m.provider} · ${m.sender_name}`, href: '/inbox' });
      }
    }
    for (const j of career.applications) {
      if (j.company.toLowerCase().includes(q) || j.role_title.toLowerCase().includes(q)) {
        results.push({ module: 'Career', id: j.id, title: `${j.company} — ${j.role_title}`, subtitle: j.status, href: '/career' });
      }
    }
    return results.slice(0, 20);
  }

  async exportAllUserData(userId: string) {
    const [profile, preferences, tasks, routines, calendarEvents, hackathons, projects, health, education, career, finance, goalsAndHabits, reminders, inbox, integrations] =
      await Promise.all([
        this.getProfile(userId),
        this.getPreferences(userId),
        this.listTasks(userId),
        this.listRoutines(userId),
        this.listCalendarEvents(userId),
        this.listHackathons(userId),
        this.listProjects(userId),
        this.getHealthOverview(userId),
        this.getEducationOverview(userId),
        this.getCareerOverview(userId),
        this.getFinanceOverview(userId),
        this.getGoalsAndHabits(userId),
        this.listReminders(userId),
        this.listInbox(userId),
        this.listIntegrations(userId),
      ]);

    return {
      exportedAt: nowIso(),
      profile,
      preferences,
      tasks,
      routines,
      calendarEvents,
      hackathons,
      projects,
      health,
      education,
      career,
      finance,
      goalsAndHabits,
      reminders,
      inbox,
      integrations: integrations.connections,
    };
  }

  async deleteUserAccount(userId: string): Promise<boolean> {
    const tables = [
      'automation_runs', 'automation_rules', 'automation_approvals', 'extracted_opportunities',
      'imported_messages', 'integration_sync_logs', 'integration_connections', 'reminders',
      'habit_logs', 'habits', 'goals', 'subscriptions', 'savings_goals', 'budgets', 'transactions',
      'career_achievements', 'job_applications', 'certifications', 'learning_resources',
      'examinations', 'study_sessions', 'subjects', 'activity_logs', 'sleep_logs', 'workouts',
      'water_logs', 'nutrition_logs', 'health_logs', 'project_updates', 'project_resources',
      'project_tasks', 'project_milestones', 'project_members', 'projects',
      'hackathon_achievements', 'hackathon_submissions', 'hackathon_rounds', 'hackathon_members',
      'hackathon_registrations', 'hackathons', 'calendar_events', 'routine_items', 'routines',
      'tasks', 'activity_events', 'audit_logs', 'user_preferences',
    ];
    for (const t of tables) {
      await this.supabase.from(t).delete().eq('user_id', userId);
    }
    const { data } = await this.supabase.from('profiles').delete().eq('id', userId).select('id');
    return Boolean(data && data.length > 0);
  }
}
