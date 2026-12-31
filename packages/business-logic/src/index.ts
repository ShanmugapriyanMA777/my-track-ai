import { createHash } from 'node:crypto';
import type {
  AutomationAlert,
  CalendarEvent,
  Examination,
  Goal,
  Habit,
  HabitLog,
  Hackathon,
  HackathonRound,
  InboxCategory,
  JobApplication,
  OpportunitySourceType,
  Project,
  ProjectMilestone,
  StudySession,
  Subject,
  SuggestedActionType,
  Task,
  Transaction,
  Budget,
} from '@mytrack/types';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function resolveTimezone(tz?: string | null): string {
  const candidate = (tz || DEFAULT_TIMEZONE).trim();
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function getUserDateKey(isoUtc: string | Date = new Date(), timezone = DEFAULT_TIMEZONE): string {
  const tz = resolveTimezone(timezone);
  const d = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function formatInUserTimezone(
  isoUtc: string | Date | null | undefined,
  timezone = DEFAULT_TIMEZONE,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    timeStyle: 'short',
  }
): string {
  if (!isoUtc) return '—';
  const d = typeof isoUtc === 'string' ? new Date(isoUtc) : isoUtc;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: resolveTimezone(timezone),
    ...options,
  }).format(d);
}

export function formatRelativeTime(isoUtc: string, now = new Date()): string {
  const target = new Date(isoUtc);
  if (Number.isNaN(target.getTime())) return '—';
  const diffMs = now.getTime() - target.getTime();
  const absMins = Math.round(Math.abs(diffMs) / 60000);
  if (absMins < 1) return 'Just now';
  if (absMins < 60) return diffMs >= 0 ? `${absMins} min ago` : `in ${absMins} min`;
  const absHours = Math.round(absMins / 60);
  if (absHours < 24) return diffMs >= 0 ? `${absHours} hr ago` : `in ${absHours} hr`;
  const absDays = Math.round(absHours / 24);
  if (absDays === 1) return diffMs >= 0 ? 'Yesterday' : 'Tomorrow';
  return diffMs >= 0 ? `${absDays}d ago` : `in ${absDays}d`;
}

export function getCountdownSummary(targetIso: string | null | undefined, now = new Date()): {
  label: string;
  isPast: boolean;
  isUrgent: boolean;
  hoursRemaining: number | null;
} {
  if (!targetIso) return { label: 'No deadline set', isPast: false, isUrgent: false, hoursRemaining: null };
  const target = new Date(targetIso);
  if (Number.isNaN(target.getTime())) {
    return { label: 'Invalid date', isPast: false, isUrgent: false, hoursRemaining: null };
  }
  const diffHours = (target.getTime() - now.getTime()) / 3600000;
  if (diffHours < 0) {
    const daysPast = Math.ceil(Math.abs(diffHours) / 24);
    return {
      label: daysPast <= 1 ? `${Math.abs(Math.round(diffHours))}h overdue` : `${daysPast}d overdue`,
      isPast: true,
      isUrgent: true,
      hoursRemaining: diffHours,
    };
  }
  if (diffHours < 24) {
    return {
      label: `${Math.max(1, Math.floor(diffHours))}h left`,
      isPast: false,
      isUrgent: true,
      hoursRemaining: diffHours,
    };
  }
  const days = Math.floor(diffHours / 24);
  const remHours = Math.floor(diffHours % 24);
  return {
    label: days <= 3 ? `${days}d ${remHours}h left` : `${days}d left`,
    isPast: false,
    isUrgent: days <= 2,
    hoursRemaining: diffHours,
  };
}

/**
 * Computes real daily productivity score (0-100) from database activity.
 * Never returns fabricated metrics for empty accounts.
 */
export function calculateDailyProductivityScore(params: {
  tasksCompletedToday: number;
  tasksDueTodayOrPending: number;
  habitsCompletedToday: number;
  activeHabitsCount: number;
  focusMinutesToday: number;
  focusTargetMinutes: number;
}): number {
  const {
    tasksCompletedToday,
    tasksDueTodayOrPending,
    habitsCompletedToday,
    activeHabitsCount,
    focusMinutesToday,
    focusTargetMinutes,
  } = params;

  const hasAnySignal =
    tasksCompletedToday > 0 ||
    tasksDueTodayOrPending > 0 ||
    habitsCompletedToday > 0 ||
    activeHabitsCount > 0 ||
    focusMinutesToday > 0;

  if (!hasAnySignal) return 0;

  const totalTaskPool = tasksCompletedToday + tasksDueTodayOrPending;
  const taskRatio = totalTaskPool > 0 ? Math.min(1, tasksCompletedToday / totalTaskPool) : 0;
  const habitRatio = activeHabitsCount > 0 ? Math.min(1, habitsCompletedToday / activeHabitsCount) : 0;
  const focusRatio = focusTargetMinutes > 0 ? Math.min(1, focusMinutesToday / focusTargetMinutes) : 0;

  // Dynamic weighting only across active dimensions so missing habits/focus doesn't distort empty setup,
  // while still rewarding real work across tasks (50%), habits (25%), and focus sessions (25%).
  const score = Math.round(taskRatio * 50 + habitRatio * 25 + focusRatio * 25);
  return Math.max(0, Math.min(100, score));
}

export function calculateGoalCompletionPct(goal: Pick<Goal, 'current_value' | 'target_value'>): number {
  if (!goal.target_value || goal.target_value <= 0) return 0;
  return Math.min(100, Math.round((goal.current_value / goal.target_value) * 100));
}

export function computeHabitStreak(logs: HabitLog[], todayKey: string): { currentStreak: number; bestStreak: number } {
  if (logs.length === 0) return { currentStreak: 0, bestStreak: 0 };
  const dateSet = new Set(logs.filter((l) => l.completed_count > 0).map((l) => l.log_date));
  const sortedDates = [...dateSet].sort();
  if (sortedDates.length === 0) return { currentStreak: 0, bestStreak: 0 };

  let bestStreak = 0;
  let running = 0;
  let prevTime: number | null = null;
  for (const d of sortedDates) {
    const t = Date.parse(`${d}T00:00:00Z`);
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevTime = t;
  }

  let currentStreak = 0;
  let cursor = new Date(`${todayKey}T00:00:00Z`);
  // Allow streak to continue if today isn't logged yet but yesterday was logged
  if (!dateSet.has(todayKey)) {
    cursor = new Date(cursor.getTime() - 86400000);
  }
  while (dateSet.has(cursor.toISOString().slice(0, 10))) {
    currentStreak += 1;
    cursor = new Date(cursor.getTime() - 86400000);
  }

  return { currentStreak, bestStreak: Math.max(bestStreak, currentStreak) };
}

export function normalizeTextForHash(input: string): string {
  return input
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeMessageDedupHash(params: {
  provider: string;
  sender: string;
  subject: string;
  receivedDateIso?: string;
}): string {
  const day = params.receivedDateIso ? params.receivedDateIso.slice(0, 10) : '';
  const payload = `${params.provider}|${normalizeTextForHash(params.sender)}|${normalizeTextForHash(params.subject)}|${day}`;
  return createHash('sha256').update(payload).digest('hex');
}

export function computeOpportunityDedupHash(title: string, organization?: string | null): string {
  const payload = `${normalizeTextForHash(title)}|${normalizeTextForHash(organization || '')}`;
  return createHash('sha256').update(payload).digest('hex');
}

export interface ExtractedMessageIntelligence {
  category: InboxCategory;
  organization: string;
  eventName: string;
  deadlineAt: string | null;
  importantDates: string[];
  eventLink: string | null;
  submissionLink: string | null;
  requiredAction: string;
  suggestedActionType: SuggestedActionType;
  confidenceScore: number;
  extractedSummary: string;
  opportunityType: 'hackathon' | 'competition' | 'challenge' | 'internship' | 'job' | 'project_invite' | 'exam' | null;
  sourceType: OpportunitySourceType;
  proposedPayload: Record<string, unknown>;
}

const URL_REGEX = /https?:\/\/[^\s<>"')]+/gi;
const DATE_REGEX =
  /\b(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}(?:\s+(?:at\s+)?\d{1,2}:\d{2}\s*(?:AM|PM|IST|UTC)?)?)\b/gi;

export function parseCandidateIsoDate(raw: string): string | null {
  const cleaned = raw.replace(/\bat\s+/i, '').replace(/\bIST\b/i, '+05:30').trim();
  const parsed = Date.parse(cleaned);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export function extractStructuredMessageData(input: {
  provider: string;
  senderName: string;
  senderHandle?: string | null;
  subject: string;
  bodyText: string;
  sourceUrl?: string | null;
}): ExtractedMessageIntelligence {
  const combined = `${input.subject}\n${input.bodyText}`;
  const lower = combined.toLowerCase();

  const urls = [...(combined.match(URL_REGEX) || [])];
  if (input.sourceUrl && !urls.includes(input.sourceUrl)) urls.unshift(input.sourceUrl);
  const submissionLink = urls.find((u) => /submit|submission|devpost|unstop\.com\/.*\/submit|form/i.test(u)) || null;
  const eventLink = urls[0] || null;

  const rawDates = [...(combined.match(DATE_REGEX) || [])];
  const parsedDates = rawDates
    .map(parseCandidateIsoDate)
    .filter((d): d is string => Boolean(d));
  const deadlineAt = parsedDates[0] || null;

  let category: InboxCategory = 'personal';
  let suggestedActionType: SuggestedActionType = 'create_task';
  let opportunityType: ExtractedMessageIntelligence['opportunityType'] = null;
  let confidence = 0.68;

  if (/\b(hackathon|unstop|devpost|shortlist|round\s*\d|prototype|team formation|submission deadline|pitch)\b/i.test(lower)) {
    category = 'hackathons';
    suggestedActionType = 'add_hackathon';
    opportunityType = 'hackathon';
    confidence = 0.91;
  } else if (/\b(internship|interview|job|assessment|coding test|offer letter|recruiter|shortlisted for role)\b/i.test(lower)) {
    category = 'career';
    suggestedActionType = 'add_career_opportunity';
    opportunityType = /intern/i.test(lower) ? 'internship' : 'job';
    confidence = 0.88;
  } else if (/\b(exam|midterm|semester|assignment|lecture|course|syllabus|college|university)\b/i.test(lower)) {
    category = 'education';
    suggestedActionType = 'create_task';
    opportunityType = 'exam';
    confidence = 0.85;
  } else if (/\b(pull request|commit|repo|github|sprint|milestone|deploy|merge|project update)\b/i.test(lower)) {
    category = 'projects';
    suggestedActionType = 'add_project_update';
    opportunityType = 'project_invite';
    confidence = 0.84;
  } else if (/\b(deadline|due|urgent|reminder|meeting|schedule|calendar)\b/i.test(lower)) {
    category = deadlineAt ? 'deadlines' : 'important';
    suggestedActionType = deadlineAt ? 'add_calendar_event' : 'create_reminder';
    confidence = 0.8;
  }

  const orgMatch = input.senderHandle?.match(/@([a-z0-9-]+)\./i);
  const organization =
    /unstop/i.test(combined)
      ? 'Unstop'
      : orgMatch && orgMatch[1] && !/gmail|yahoo|outlook/i.test(orgMatch[1])
        ? orgMatch[1].charAt(0).toUpperCase() + orgMatch[1].slice(1)
        : input.senderName;

  const eventName = input.subject.replace(/^(re|fwd|fw):\s*/i, '').trim().slice(0, 140);

  let requiredAction = 'Review details and confirm follow-up task.';
  if (category === 'hackathons') {
    requiredAction = /confirm|registered/i.test(lower)
      ? 'Verify registration status and prepare round deliverables.'
      : 'Track hackathon deadline and submission checklist.';
  } else if (category === 'career') {
    requiredAction = /interview/i.test(lower)
      ? 'Confirm interview slot and add preparation block.'
      : 'Track application update and assessment deadline.';
  } else if (category === 'education') {
    requiredAction = 'Schedule study block before academic deadline.';
  }

  const sourceType: OpportunitySourceType =
    input.provider === 'gmail' || input.provider === 'unstop'
      ? 'gmail_extraction'
      : input.provider === 'whatsapp_notification'
        ? 'whatsapp_notification'
        : input.provider === 'whatsapp_share'
          ? 'whatsapp_share'
          : 'imported_file';

  const summary = `${organization}: ${eventName}${deadlineAt ? ` (Deadline: ${formatInUserTimezone(deadlineAt)})` : ''}. ${requiredAction}`;

  return {
    category,
    organization,
    eventName,
    deadlineAt,
    importantDates: parsedDates,
    eventLink,
    submissionLink,
    requiredAction,
    suggestedActionType,
    confidenceScore: confidence,
    extractedSummary: summary,
    opportunityType,
    sourceType,
    proposedPayload: {
      title: eventName,
      organization,
      deadline_at: deadlineAt,
      event_url: eventLink,
      submission_url: submissionLink,
      category,
      required_action: requiredAction,
      source_provider: input.provider,
    },
  };
}

export interface ConflictDetectionResult {
  hasConflict: boolean;
  existingTitle?: string;
  existingDate?: string;
  incomingDate?: string;
  message?: string;
}

/**
 * Checks whether an incoming extracted deadline conflicts with an existing Hackathon,
 * Task, Examination, or Job Application deadline for the same event/title.
 */
export function detectDeadlineConflict(params: {
  incomingTitle: string;
  incomingDeadlineIso: string | null;
  existingHackathons: Array<Pick<Hackathon, 'name' | 'submission_deadline'>>;
  existingTasks: Array<Pick<Task, 'title' | 'due_at'>>;
  existingJobs: Array<Pick<JobApplication, 'company' | 'role_title' | 'assessment_deadline' | 'interview_at'>>;
}): ConflictDetectionResult {
  if (!params.incomingDeadlineIso) return { hasConflict: false };
  const incomingTime = Date.parse(params.incomingDeadlineIso);
  if (Number.isNaN(incomingTime)) return { hasConflict: false };

  const normIncoming = normalizeTextForHash(params.incomingTitle);
  const incomingTokens = new Set(normIncoming.split(' ').filter((w) => w.length > 2));
  if (incomingTokens.size === 0) return { hasConflict: false };

  const matchesTitle = (candidate: string) => {
    const tokens = normalizeTextForHash(candidate).split(' ').filter((w) => w.length > 2);
    if (tokens.length === 0) return false;
    const overlap = tokens.filter((t) => incomingTokens.has(t)).length;
    return overlap >= Math.min(2, Math.min(tokens.length, incomingTokens.size));
  };

  for (const h of params.existingHackathons) {
    if (h.submission_deadline && matchesTitle(h.name)) {
      const existingTime = Date.parse(h.submission_deadline);
      if (!Number.isNaN(existingTime) && Math.abs(existingTime - incomingTime) > 3600000) {
        return {
          hasConflict: true,
          existingTitle: h.name,
          existingDate: h.submission_deadline,
          incomingDate: params.incomingDeadlineIso,
          message: `Date conflict detected for "${h.name}": existing record shows ${formatInUserTimezone(h.submission_deadline)}, incoming message states ${formatInUserTimezone(params.incomingDeadlineIso)}. Review before updating.`,
        };
      }
    }
  }

  for (const t of params.existingTasks) {
    if (t.due_at && matchesTitle(t.title)) {
      const existingTime = Date.parse(t.due_at);
      if (!Number.isNaN(existingTime) && Math.abs(existingTime - incomingTime) > 3600000) {
        return {
          hasConflict: true,
          existingTitle: t.title,
          existingDate: t.due_at,
          incomingDate: params.incomingDeadlineIso,
          message: `Date conflict detected for task "${t.title}": existing due date is ${formatInUserTimezone(t.due_at)}, incoming message states ${formatInUserTimezone(params.incomingDeadlineIso)}.`,
        };
      }
    }
  }

  for (const j of params.existingJobs) {
    const targetDate = j.interview_at || j.assessment_deadline;
    if (targetDate && (matchesTitle(j.company) || matchesTitle(`${j.company} ${j.role_title}`))) {
      const existingTime = Date.parse(targetDate);
      if (!Number.isNaN(existingTime) && Math.abs(existingTime - incomingTime) > 3600000) {
        return {
          hasConflict: true,
          existingTitle: `${j.company} — ${j.role_title}`,
          existingDate: targetDate,
          incomingDate: params.incomingDeadlineIso,
          message: `Schedule conflict for ${j.company}: existing record has ${formatInUserTimezone(targetDate)}, incoming message states ${formatInUserTimezone(params.incomingDeadlineIso)}.`,
        };
      }
    }
  }

  return { hasConflict: false };
}

export function suggestDailyScheduleBlocks(params: {
  tasks: Task[];
  dateKey: string;
  timezone: string;
  startHour?: number;
  endHour?: number;
}): Array<{
  taskId: string;
  title: string;
  priority: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  reason: string;
}> {
  const priorityWeight: Record<string, number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
  };

  const pending = params.tasks
    .filter((t) => t.status === 'todo' || t.status === 'in_progress')
    .sort((a, b) => {
      const pw = (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      if (pw !== 0) return pw;
      const ad = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
      const bd = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
      return ad - bd;
    });

  let cursorMinutes = (params.startHour ?? 9) * 60;
  const maxMinutes = (params.endHour ?? 20) * 60;
  const blocks: Array<{
    taskId: string;
    title: string;
    priority: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    reason: string;
  }> = [];

  const fmtClock = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

  for (const t of pending) {
    const dur = Math.min(120, Math.max(25, t.estimated_minutes || 45));
    if (cursorMinutes + dur > maxMinutes) break;
    blocks.push({
      taskId: t.id,
      title: t.title,
      priority: t.priority,
      startTime: `${params.dateKey} ${fmtClock(cursorMinutes)}`,
      endTime: `${params.dateKey} ${fmtClock(cursorMinutes + dur)}`,
      durationMinutes: dur,
      reason: t.due_at
        ? `Priority ${t.priority}, due ${formatInUserTimezone(t.due_at, params.timezone)}`
        : `Priority ${t.priority}`,
    });
    cursorMinutes += dur + 15; // 15 min recovery buffer
  }

  return blocks;
}

export function generateHackathonChecklist(hackathon: Pick<Hackathon, 'name' | 'current_round' | 'problem_statement'>): Array<{
  id: string;
  label: string;
  done: boolean;
}> {
  const roundLabel = hackathon.current_round || 'Current Round';
  return [
    { id: 'chk-1', label: `Confirm team roster and roles for ${hackathon.name}`, done: false },
    { id: 'chk-2', label: `Lock scope aligned with problem statement (${roundLabel})`, done: Boolean(hackathon.problem_statement) },
    { id: 'chk-3', label: 'Verify working GitHub repository & README setup instructions', done: false },
    { id: 'chk-4', label: 'Record 2–3 minute product demo walkthrough video', done: false },
    { id: 'chk-5', label: 'Finalize pitch deck (Problem, Architecture, Live Demo, Impact)', done: false },
    { id: 'chk-6', label: 'Test live deployment URL in incognito session 2 hours before deadline', done: false },
  ];
}

export function summarizeMonthlyFinance(params: {
  transactions: Transaction[];
  budgets: Budget[];
  monthKey: string;
}): {
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  byCategory: Array<{ category: string; spent: number; limit: number | null; overBudget: boolean }>;
} {
  const inMonth = params.transactions.filter((t) => t.occurred_at.slice(0, 7) === params.monthKey);
  let totalIncome = 0;
  let totalExpense = 0;
  const expenseMap = new Map<string, number>();

  for (const tx of inMonth) {
    if (tx.tx_type === 'income') {
      totalIncome += Number(tx.amount);
    } else {
      const amt = Number(tx.amount);
      totalExpense += amt;
      expenseMap.set(tx.category, (expenseMap.get(tx.category) || 0) + amt);
    }
  }

  const categories = new Set<string>([
    ...expenseMap.keys(),
    ...params.budgets.filter((b) => b.month_key === params.monthKey).map((b) => b.category),
  ]);

  const byCategory = [...categories].map((category) => {
    const spent = Number((expenseMap.get(category) || 0).toFixed(2));
    const budget = params.budgets.find((b) => b.month_key === params.monthKey && b.category === category);
    const limit = budget ? Number(budget.monthly_limit) : null;
    return {
      category,
      spent,
      limit,
      overBudget: limit !== null && spent > limit,
    };
  });

  byCategory.sort((a, b) => b.spent - a.spent);

  return {
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    netSavings: Number((totalIncome - totalExpense).toFixed(2)),
    byCategory,
  };
}

export function computeAnalyticsSummary(params: {
  tasks: Task[];
  projects: Project[];
  hackathons: Hackathon[];
  studySessions: StudySession[];
  habits: Habit[];
  habitLogs: HabitLog[];
  transactions: Transaction[];
  daysWindow: number;
  timezone?: string;
}) {
  const tz = resolveTimezone(params.timezone);
  const now = new Date();
  const cutoffMs = now.getTime() - params.daysWindow * 86400000;

  const recentTasks = params.tasks.filter((t) => Date.parse(t.created_at) >= cutoffMs || (t.completed_at && Date.parse(t.completed_at) >= cutoffMs));
  const completedTasks = recentTasks.filter((t) => t.status === 'completed').length;
  const totalTasks = recentTasks.length;

  const recentStudy = params.studySessions.filter((s) => Date.parse(s.studied_at) >= cutoffMs);
  const totalStudyHours = Number((recentStudy.reduce((acc, s) => acc + s.duration_minutes, 0) / 60).toFixed(1));

  const avgProjectProgress =
    params.projects.length > 0
      ? Math.round(params.projects.reduce((acc, p) => acc + p.progress_percentage, 0) / params.projects.length)
      : 0;

  const recentHabitLogs = params.habitLogs.filter((l) => Date.parse(`${l.log_date}T00:00:00Z`) >= cutoffMs);
  const habitCheckins = recentHabitLogs.reduce((acc, l) => acc + (l.completed_count > 0 ? 1 : 0), 0);

  const dailyBuckets: Array<{ date: string; tasksCompleted: number; studyMinutes: number; expense: number }> = [];
  for (let i = Math.min(params.daysWindow, 30) - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = getUserDateKey(d, tz);
    const tasksDone = params.tasks.filter((t) => t.completed_at && getUserDateKey(t.completed_at, tz) === key).length;
    const studyMin = params.studySessions
      .filter((s) => getUserDateKey(s.studied_at, tz) === key)
      .reduce((acc, s) => acc + s.duration_minutes, 0);
    const expense = params.transactions
      .filter((tx) => tx.tx_type === 'expense' && getUserDateKey(tx.occurred_at, tz) === key)
      .reduce((acc, tx) => acc + Number(tx.amount), 0);
    dailyBuckets.push({ date: key, tasksCompleted: tasksDone, studyMinutes: studyMin, expense: Number(expense.toFixed(2)) });
  }

  return {
    windowDays: params.daysWindow,
    completedTasks,
    totalTasks,
    taskCompletionRatePct: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    avgProjectProgressPct: avgProjectProgress,
    activeProjectsCount: params.projects.filter((p) => !['completed', 'archived'].includes(p.status)).length,
    hackathonsCount: params.hackathons.length,
    totalStudyHours,
    habitCheckins,
    activeHabitsCount: params.habits.filter((h) => h.is_active).length,
    dailySeries: dailyBuckets,
  };
}

export interface RuleAutomationReport {
  generatedAtUtc: string;
  timezone: string;
  overdueTasks: Array<{ id: string; title: string; priority: string; due_at: string; hoursOverdue: number }>;
  dueSoonTasks: Array<{ id: string; title: string; due_at: string; hoursRemaining: number }>;
  taskCompletionRatePct: number;
  hackathonAlerts: Array<{
    hackathonId: string;
    name: string;
    countdownLabel: string;
    incompleteChecklistCount: number;
    status: string;
  }>;
  overdueMilestones: Array<{ projectId: string; projectName: string; milestoneTitle: string; due_date: string }>;
  completableProjects: Array<{ projectId: string; name: string }>;
  alerts: AutomationAlert[];
  dailyReport: {
    dateKey: string;
    scheduledEventsCount: number;
    tasksCompletedToday: number;
    tasksPendingCount: number;
    overdueCount: number;
    dailyCompletionRatePct: number;
    summaryText: string;
  };
  weeklyReport: {
    tasksCompleted7d: number;
    tasksPending: number;
    studyHours7d: number;
    avgProjectProgressPct: number;
    activeHackathonsCount: number;
    avgGoalCompletionPct: number;
    summaryText: string;
  };
}

/**
 * Deterministic rule-based automation analyzer across tasks, hackathons, projects,
 * daily schedule, and weekly metrics. Zero AI/LLM dependencies.
 */
export function runRuleBasedAutomationSuite(params: {
  timezone?: string;
  now?: Date;
  tasks: Task[];
  calendarEvents: CalendarEvent[];
  hackathons: Hackathon[];
  hackathonRounds: HackathonRound[];
  projects: Project[];
  projectMilestones: ProjectMilestone[];
  studySessions: StudySession[];
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  transactions: Transaction[];
  pendingApprovalsCount: number;
}): RuleAutomationReport {
  const tz = resolveTimezone(params.timezone);
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const todayKey = getUserDateKey(now, tz);

  const openTasks = params.tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress');
  const completedTasks = params.tasks.filter((t) => t.status === 'completed');
  const tasksCompletedToday = completedTasks.filter(
    (t) => t.completed_at && getUserDateKey(t.completed_at, tz) === todayKey
  ).length;

  const overdueTasks = openTasks
    .filter((t) => t.due_at && Date.parse(t.due_at) < nowMs)
    .map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      due_at: t.due_at!,
      hoursOverdue: Math.max(1, Math.round((nowMs - Date.parse(t.due_at!)) / 3600000)),
    }))
    .sort((a, b) => b.hoursOverdue - a.hoursOverdue);

  const dueSoonTasks = openTasks
    .filter((t) => {
      if (!t.due_at) return false;
      const diffHrs = (Date.parse(t.due_at) - nowMs) / 3600000;
      return diffHrs >= 0 && diffHrs <= 24;
    })
    .map((t) => ({
      id: t.id,
      title: t.title,
      due_at: t.due_at!,
      hoursRemaining: Math.max(1, Math.round((Date.parse(t.due_at!) - nowMs) / 3600000)),
    }));

  const taskCompletionRatePct =
    params.tasks.length > 0 ? Math.round((completedTasks.length / params.tasks.length) * 100) : 0;

  const activeHackathons = params.hackathons.filter((h) => !['completed', 'rejected'].includes(h.status));
  const hackathonAlerts = activeHackathons.map((h) => {
    const rounds = params.hackathonRounds.filter((r) => r.hackathon_id === h.id);
    const incompleteChecklistCount = rounds.reduce(
      (acc, r) => acc + (r.checklist || []).filter((c) => !c.done).length,
      0
    );
    return {
      hackathonId: h.id,
      name: h.name,
      countdownLabel: getCountdownSummary(h.submission_deadline, now).label,
      incompleteChecklistCount,
      status: h.status,
    };
  });

  const overdueMilestones = params.projectMilestones
    .filter((m) => !m.is_completed && m.due_date && m.due_date < todayKey)
    .map((m) => {
      const proj = params.projects.find((p) => p.id === m.project_id);
      return {
        projectId: m.project_id,
        projectName: proj?.name || 'Project',
        milestoneTitle: m.title,
        due_date: m.due_date!,
      };
    });

  const completableProjects = params.projects
    .filter((p) => p.progress_percentage === 100 && ['planning', 'development', 'testing'].includes(p.status))
    .map((p) => ({ projectId: p.id, name: p.name }));

  const todayEvents = params.calendarEvents.filter((e) => getUserDateKey(e.start_at, tz) === todayKey);
  const dailyDenom = tasksCompletedToday + openTasks.length;
  const dailyCompletionRatePct = dailyDenom > 0 ? Math.round((tasksCompletedToday / dailyDenom) * 100) : 0;

  const weeklySummary = computeAnalyticsSummary({
    tasks: params.tasks,
    projects: params.projects,
    hackathons: params.hackathons,
    studySessions: params.studySessions,
    habits: params.habits,
    habitLogs: params.habitLogs,
    transactions: params.transactions,
    daysWindow: 7,
    timezone: tz,
  });

  const activeGoals = params.goals.filter((g) => g.status === 'active');
  const avgGoalCompletionPct =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((acc, g) => acc + calculateGoalCompletionPct(g), 0) / activeGoals.length)
      : 0;

  const alerts: AutomationAlert[] = [];
  if (overdueTasks.length > 0) {
    alerts.push({
      id: 'rule-overdue-tasks',
      category: 'planner',
      title: `${overdueTasks.length} overdue task${overdueTasks.length === 1 ? '' : 's'} detected`,
      summary: `Oldest overdue: "${overdueTasks[0]!.title}" (${overdueTasks[0]!.hoursOverdue}h overdue).`,
      severity: 'attention',
      action_label: 'Open Planner',
      action_href: '/planner',
      created_at: now.toISOString(),
    });
  }
  if (params.pendingApprovalsCount > 0) {
    alerts.push({
      id: 'rule-inbox-pending',
      category: 'inbox',
      title: `${params.pendingApprovalsCount} inbox item${params.pendingApprovalsCount === 1 ? '' : 's'} awaiting confirmation`,
      summary: 'Rule-based parser queued extracted deadlines or tasks for review.',
      severity: 'info',
      action_label: 'Review Inbox',
      action_href: '/inbox',
      created_at: now.toISOString(),
    });
  }
  const urgentHack = hackathonAlerts.find((h) => h.incompleteChecklistCount > 0);
  if (urgentHack) {
    alerts.push({
      id: 'rule-hackathon-checklist',
      category: 'hackathons',
      title: `${urgentHack.name}: ${urgentHack.incompleteChecklistCount} checklist item${urgentHack.incompleteChecklistCount === 1 ? '' : 's'} left`,
      summary: `Status: ${urgentHack.status.replace(/_/g, ' ')} (${urgentHack.countdownLabel}).`,
      severity: 'info',
      action_label: 'Open Hackathon',
      action_href: `/hackathons/${urgentHack.hackathonId}`,
      created_at: now.toISOString(),
    });
  }
  if (overdueMilestones.length > 0) {
    alerts.push({
      id: 'rule-overdue-milestones',
      category: 'projects',
      title: `${overdueMilestones.length} overdue project milestone${overdueMilestones.length === 1 ? '' : 's'}`,
      summary: `${overdueMilestones[0]!.projectName}: ${overdueMilestones[0]!.milestoneTitle} (due ${overdueMilestones[0]!.due_date}).`,
      severity: 'attention',
      action_label: 'View Project',
      action_href: `/projects/${overdueMilestones[0]!.projectId}`,
      created_at: now.toISOString(),
    });
  }

  const dailySummaryText =
    `Daily report (${todayKey}, ${tz}): ${tasksCompletedToday} task(s) completed today, ` +
    `${openTasks.length} pending (${overdueTasks.length} overdue), ` +
    `${todayEvents.length} scheduled event(s), daily completion rate ${dailyCompletionRatePct}%.`;

  const weeklySummaryText =
    `Weekly report (7d): ${weeklySummary.completedTasks} task(s) completed, ${openTasks.length} pending, ` +
    `${weeklySummary.totalStudyHours} study hours logged, avg project progress ${weeklySummary.avgProjectProgressPct}%, ` +
    `${activeHackathons.length} active hackathon(s), avg goal completion ${avgGoalCompletionPct}%.`;

  return {
    generatedAtUtc: now.toISOString(),
    timezone: tz,
    overdueTasks,
    dueSoonTasks,
    taskCompletionRatePct,
    hackathonAlerts,
    overdueMilestones,
    completableProjects,
    alerts,
    dailyReport: {
      dateKey: todayKey,
      scheduledEventsCount: todayEvents.length,
      tasksCompletedToday,
      tasksPendingCount: openTasks.length,
      overdueCount: overdueTasks.length,
      dailyCompletionRatePct,
      summaryText: dailySummaryText,
    },
    weeklyReport: {
      tasksCompleted7d: weeklySummary.completedTasks,
      tasksPending: openTasks.length,
      studyHours7d: weeklySummary.totalStudyHours,
      avgProjectProgressPct: weeklySummary.avgProjectProgressPct,
      activeHackathonsCount: activeHackathons.length,
      avgGoalCompletionPct,
      summaryText: weeklySummaryText,
    },
  };
}

export function generateDeterministicStudySummary(params: {
  subjects: Subject[];
  studySessions: StudySession[];
  examinations: Examination[];
  timezone?: string;
}): string {
  const tz = resolveTimezone(params.timezone);
  const weekCutoff = Date.now() - 7 * 86400000;
  const recentSessions = params.studySessions.filter((s) => Date.parse(s.studied_at) >= weekCutoff);
  const totalHours = Number((recentSessions.reduce((acc, s) => acc + s.duration_minutes, 0) / 60).toFixed(1));
  const upcomingExams = params.examinations
    .filter((e) => e.status === 'upcoming')
    .sort((a, b) => Date.parse(a.exam_date) - Date.parse(b.exam_date));

  const lines: string[] = [
    `Weekly study report: ${totalHours} hours logged across ${recentSessions.length} session(s) in the last 7 days.`,
  ];

  for (const subj of params.subjects.slice(0, 6)) {
    const mins = recentSessions.filter((s) => s.subject_id === subj.id).reduce((acc, s) => acc + s.duration_minutes, 0);
    const hrs = Number((mins / 60).toFixed(1));
    const gap = Math.max(0, Number((subj.target_hours_weekly - hrs).toFixed(1)));
    lines.push(`- ${subj.name}: ${hrs}h / ${subj.target_hours_weekly}h weekly target${gap > 0 ? ` (${gap}h remaining)` : ' (target met)'}`);
  }

  if (upcomingExams.length > 0) {
    lines.push(`Upcoming exam priority: ${upcomingExams[0]!.title} on ${formatInUserTimezone(upcomingExams[0]!.exam_date, tz)}.`);
  } else {
    lines.push('No upcoming examinations scheduled.');
  }

  return lines.join('\n');
}

export function generateDeterministicGoalSummary(params: {
  goals: Goal[];
  habits: Habit[];
}): string {
  const lines: string[] = [];
  if (params.goals.length === 0 && params.habits.length === 0) {
    return 'No active goals or habits configured yet. Add a goal or habit to compute pacing metrics.';
  }
  const activeGoals = params.goals.filter((g) => g.status === 'active');
  if (activeGoals.length > 0) {
    lines.push(`Active goals (${activeGoals.length}):`);
    for (const g of activeGoals.slice(0, 6)) {
      const pct = calculateGoalCompletionPct(g);
      const remaining = Math.max(0, Number((g.target_value - g.current_value).toFixed(2)));
      lines.push(`- ${g.title} (${g.horizon}): ${pct}% complete, ${remaining} ${g.unit} remaining.`);
    }
  }
  const inactiveStreaks = params.habits.filter((h) => h.is_active && h.current_streak === 0);
  if (inactiveStreaks.length > 0) {
    lines.push(`Habits needing today's check-in (${inactiveStreaks.length}): ${inactiveStreaks.map((h) => h.title).join(', ')}.`);
  }
  return lines.join('\n');
}

export function generateDeterministicPitchTemplate(hackathon: Pick<Hackathon, 'name' | 'organizer' | 'current_round' | 'problem_statement' | 'project_title' | 'team_name'>): string {
  return [
    `Pitch & Submission Outline — ${hackathon.name} (${hackathon.organizer})`,
    `Round: ${hackathon.current_round || 'Round 1'} | Team: ${hackathon.team_name || 'Unassigned'} | Project: ${hackathon.project_title || 'TBD'}`,
    `1. Problem Statement: ${hackathon.problem_statement || 'Summarize the concrete user pain point and target metrics.'}`,
    `2. Solution & Architecture: Describe core workflow, data flow, and why your design works reliably.`,
    `3. Live Demo Plan (90s): Show primary user path end-to-end with real persisted data.`,
    `4. Impact & Next Steps: State measurable outcomes and post-hackathon roadmap.`,
  ].join('\n');
}

export function parseIcsCalendarEvents(icsContent: string): Array<{
  uid: string;
  title: string;
  start_at: string;
  end_at: string;
  location: string | null;
  description: string | null;
}> {
  const unfolded = icsContent.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const events: Array<{
    uid: string;
    title: string;
    start_at: string;
    end_at: string;
    location: string | null;
    description: string | null;
  }> = [];

  const parseIcsDate = (val?: string): string | null => {
    if (!val) return null;
    const clean = val.trim();
    const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
    if (m) {
      const [, y, mo, d, h = '09', mi = '00', s = '00', z] = m;
      const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${z ? 'Z' : '+05:30'}`;
      const ts = Date.parse(iso);
      return Number.isNaN(ts) ? null : new Date(ts).toISOString();
    }
    const ts = Date.parse(clean);
    return Number.isNaN(ts) ? null : new Date(ts).toISOString();
  };

  for (const block of blocks) {
    const endIdx = block.search(/END:VEVENT/i);
    const body = endIdx >= 0 ? block.slice(0, endIdx) : block;
    const getField = (key: string) => {
      const rx = new RegExp(`^${key}(?:;[^:]*)?:(.*)$`, 'im');
      const m = body.match(rx);
      return m?.[1]?.replace(/\\n/g, '\n').replace(/\\,/g, ',').trim() || undefined;
    };

    const summary = getField('SUMMARY');
    const startAt = parseIcsDate(getField('DTSTART'));
    if (!summary || !startAt) continue;
    const endAt = parseIcsDate(getField('DTEND')) || new Date(Date.parse(startAt) + 3600000).toISOString();
    const uid = getField('UID') || createHash('sha256').update(`${summary}|${startAt}`).digest('hex').slice(0, 24);

    events.push({
      uid,
      title: summary.slice(0, 180),
      start_at: startAt,
      end_at: endAt,
      location: getField('LOCATION')?.slice(0, 180) || null,
      description: getField('DESCRIPTION')?.slice(0, 1500) || null,
    });
  }
  return events;
}

export function exportCalendarEventsToIcs(events: CalendarEvent[]): string {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '20260101T000000Z';
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyTrack AI//Calendar Export//EN'];
  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@mytrack.local`);
    lines.push(`DTSTAMP:${fmt(ev.created_at || new Date().toISOString())}`);
    lines.push(`DTSTART:${fmt(ev.start_at)}`);
    lines.push(`DTEND:${fmt(ev.end_at)}`);
    lines.push(`SUMMARY:${ev.title.replace(/[\r\n]+/g, ' ')}`);
    if (ev.location) lines.push(`LOCATION:${ev.location.replace(/[\r\n]+/g, ' ')}`);
    if (ev.description) lines.push(`DESCRIPTION:${ev.description.replace(/[\r\n]+/g, ' ')}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export interface ParsedVoiceCommand {
  target: 'task' | 'reminder' | 'inbox';
  title: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  dueAtIso: string | null;
  transcript: string;
}

/**
 * Deterministic rule-based voice dictation parser (zero paid API keys).
 * Extracts target module (task, reminder, or inbox), priority, category, and due date/time
 * from spoken transcripts so users can review and confirm before saving.
 */
export function parseVoiceDictationCommand(
  rawTranscript: string,
  timezone = DEFAULT_TIMEZONE,
  now = new Date()
): ParsedVoiceCommand {
  const transcript = rawTranscript.replace(/\s+/g, ' ').trim();
  const lower = transcript.toLowerCase();

  let target: ParsedVoiceCommand['target'] = 'task';
  if (/^(?:set\s+a?\s*reminder|remind\s+me)\b/i.test(lower) || /\breminder\b/i.test(lower)) {
    target = 'reminder';
  } else if (/^(?:inbox|capture|log\s+message|save\s+alert)\b/i.test(lower)) {
    target = 'inbox';
  }

  let priority: ParsedVoiceCommand['priority'] = 'medium';
  if (/\b(critical|urgent|asap)\b/i.test(lower)) priority = 'critical';
  else if (/\bhigh\s*priority\b|\bimportant\b/i.test(lower)) priority = 'high';
  else if (/\blow\s*priority\b/i.test(lower)) priority = 'low';

  let category = 'General';
  if (/\b(hackathon|unstop|devpost|pitch|round)\b/i.test(lower)) category = 'Hackathons';
  else if (/\b(exam|study|assignment|quiz|lecture|college|homework)\b/i.test(lower)) category = 'Education';
  else if (/\b(internship|interview|resume|job|career|application)\b/i.test(lower)) category = 'Career';
  else if (/\b(project|github|deploy|repo|bug|milestone|code)\b/i.test(lower)) category = 'Projects';
  else if (/\b(workout|gym|run|water|sleep|health|doctor|diet)\b/i.test(lower)) category = 'Health';
  else if (/\b(budget|rent|expense|bill|subscription|finance)\b/i.test(lower)) category = 'Finance';

  // Extract time (e.g., "at 5 pm", "at 17:30", "9:15am")
  let hours = 18;
  let minutes = 0;
  let hasExplicitTime = false;
  const timeMatch = lower.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(?:at\s+)(\d{1,2}):(\d{2})\b/i);
  if (timeMatch) {
    hasExplicitTime = true;
    if (timeMatch[1]) {
      hours = Number(timeMatch[1]);
      minutes = Number(timeMatch[2] || '0');
      const mer = (timeMatch[3] || '').toLowerCase();
      if (mer === 'pm' && hours < 12) hours += 12;
      if (mer === 'am' && hours === 12) hours = 0;
    } else if (timeMatch[4]) {
      hours = Number(timeMatch[4]);
      minutes = Number(timeMatch[5] || '0');
    }
    hours = Math.min(23, Math.max(0, hours));
    minutes = Math.min(59, Math.max(0, minutes));
  }

  let dueAtIso: string | null = null;
  const rawDates = transcript.match(DATE_REGEX) || [];
  if (rawDates[0]) {
    dueAtIso = parseCandidateIsoDate(rawDates[0]);
  } else if (/\b(today|tonight|tomorrow|next\s+week)\b/i.test(lower) || hasExplicitTime) {
    const baseKey = getUserDateKey(now, timezone);
    const offsetDays = /\btomorrow\b/i.test(lower) ? 1 : /\bnext\s+week\b/i.test(lower) ? 7 : 0;
    const baseMs = Date.parse(`${baseKey}T00:00:00Z`) + offsetDays * 86400000;
    const dateKey = new Date(baseMs).toISOString().slice(0, 10);
    const hh = String(hours).padStart(2, '0');
    const mm = String(minutes).padStart(2, '0');
    // Construct timestamp in user's local offset using Asia/Kolkata (+05:30) or UTC fallback
    const resolvedTz = resolveTimezone(timezone);
    const tzOffset = resolvedTz === 'Asia/Kolkata' ? '+05:30' : 'Z';
    const candidate = Date.parse(`${dateKey}T${hh}:${mm}:00${tzOffset}`);
    if (!Number.isNaN(candidate)) {
      dueAtIso = new Date(candidate).toISOString();
    }
  }

  let cleanedTitle = transcript
    .replace(/^(?:please\s+)?(?:add|create|make|set|capture|log)\s+(?:a\s+)?(?:new\s+)?(?:critical|urgent|high\s+priority|low\s+priority)?\s*(?:task|todo|reminder|note|inbox(?:\s+item)?)\s*(?:to|for|about)?\s*/i, '')
    .replace(/^(?:remind\s+me)\s+(?:today|tomorrow|next\s+week)?\s*(?:at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?\s*(?:to\s+)?/i, '')
    .replace(/\b(?:today|tonight|tomorrow|next\s+week)\b\s*/gi, '')
    .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, '')
    .replace(/\s+(?:with\s+)?(?:critical|high|medium|low)\s+priority\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleanedTitle) cleanedTitle = transcript;
  cleanedTitle = cleanedTitle.charAt(0).toUpperCase() + cleanedTitle.slice(1);

  return {
    target,
    title: cleanedTitle.slice(0, 180),
    priority,
    category,
    dueAtIso,
    transcript,
  };
}
