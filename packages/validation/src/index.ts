import { z } from 'zod';

export const safeUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), { message: 'Only http/https URLs are allowed' });

export const optionalSafeUrlSchema = z
  .union([safeUrlSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' || v === undefined ? null : v));

export const signUpSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password must not exceed 128 characters'),
  full_name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  timezone: z.string().trim().min(3).default('Asia/Kolkata'),
});

export const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(400).nullable().optional(),
  role_title: z.string().trim().max(80).nullable().optional(),
  timezone: z.string().trim().min(3).max(64).optional(),
  onboarding_completed: z.boolean().optional(),
  health_privacy_locked: z.boolean().optional(),
});

export const preferencesUpdateSchema = z.object({
  timezone: z.string().trim().min(3).max(64).optional(),
  currency: z.string().trim().length(3).optional(),
  daily_focus_target_minutes: z.number().int().min(0).max(1440).optional(),
  daily_water_target_ml: z.number().int().min(0).max(10000).optional(),
  daily_sleep_target_hours: z.number().min(0).max(24).optional(),
  morning_briefing_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  evening_summary_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  rule_auto_extract: z.boolean().optional(),
  require_approval_for_mutations: z.boolean().optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(180),
  description: z.string().trim().max(2000).nullable().optional(),
  priority: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  status: z.enum(['todo', 'in_progress', 'completed', 'cancelled']).default('todo'),
  category: z.string().trim().min(1).max(60).default('General'),
  due_at: z.string().nullable().optional(),
  reminder_at: z.string().nullable().optional(),
  is_recurring: z.boolean().default(false),
  recurrence_rule: z.string().trim().max(120).nullable().optional(),
  time_block_start: z.string().nullable().optional(),
  time_block_end: z.string().nullable().optional(),
  estimated_minutes: z.number().int().min(1).max(1440).nullable().optional(),
  progress_percentage: z.number().int().min(0).max(100).default(0),
  depends_on_task_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  hackathon_id: z.string().uuid().nullable().optional(),
  source_provider: z.string().trim().max(40).nullable().optional(),
  source_reference: z.string().trim().max(240).nullable().optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export const hackathonStatusEnum = z.enum([
  'interested',
  'registration_pending',
  'registered',
  'team_formation',
  'idea_development',
  'development',
  'submission_pending',
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'completed',
  'rejected',
]);

export const hackathonCreateSchema = z.object({
  name: z.string().trim().min(2).max(180),
  organizer: z.string().trim().min(1).max(140),
  platform_source: z
    .enum(['manual', 'unstop', 'gmail', 'whatsapp', 'imported_file', 'official_api'])
    .default('manual'),
  source_reference: z.string().trim().max(240).nullable().optional(),
  registration_date: z.string().nullable().optional(),
  submission_deadline: z.string().nullable().optional(),
  presentation_date: z.string().nullable().optional(),
  current_round: z.string().trim().max(100).nullable().optional(),
  status: hackathonStatusEnum.default('interested'),
  problem_statement: z.string().trim().max(3000).nullable().optional(),
  project_title: z.string().trim().max(180).nullable().optional(),
  team_name: z.string().trim().max(120).nullable().optional(),
  event_url: optionalSafeUrlSchema,
  result_status: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  pitch_notes: z.string().trim().max(4000).nullable().optional(),
});

export const hackathonUpdateSchema = hackathonCreateSchema.partial();

export const projectCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(3000).nullable().optional(),
  category: z.string().trim().min(1).max(60).default('Engineering'),
  status: z
    .enum(['idea', 'planning', 'development', 'testing', 'completed', 'on_hold', 'archived'])
    .default('planning'),
  objectives: z.string().trim().max(3000).nullable().optional(),
  tech_stack: z.array(z.string().trim().min(1).max(40)).default([]),
  progress_percentage: z.number().int().min(0).max(100).default(0),
  github_repo_url: optionalSafeUrlSchema,
  live_url: optionalSafeUrlSchema,
  documentation_md: z.string().max(20000).nullable().optional(),
  target_date: z.string().nullable().optional(),
});

export const projectUpdateSchema = projectCreateSchema.partial();

export const healthEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('biometrics'),
    logged_date: z.string(),
    weight_kg: z.number().positive().max(400).nullable().optional(),
    resting_hr: z.number().int().min(25).max(240).nullable().optional(),
    mood_score: z.number().int().min(1).max(10).nullable().optional(),
    energy_score: z.number().int().min(1).max(10).nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
  }),
  z.object({
    kind: z.literal('workout'),
    title: z.string().trim().min(1).max(140),
    workout_type: z.string().trim().min(1).max(60).default('Strength'),
    duration_minutes: z.number().int().min(1).max(720),
    calories_burned: z.number().int().min(0).max(10000).nullable().optional(),
    intensity: z.enum(['light', 'moderate', 'vigorous']).default('moderate'),
    performed_at: z.string().optional(),
    notes: z.string().max(1000).nullable().optional(),
  }),
  z.object({
    kind: z.literal('nutrition'),
    meal_type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    food_name: z.string().trim().min(1).max(160),
    calories: z.number().int().min(0).max(10000),
    protein_g: z.number().min(0).max(1000).default(0),
    carbs_g: z.number().min(0).max(1000).default(0),
    fat_g: z.number().min(0).max(1000).default(0),
    logged_at: z.string().optional(),
  }),
  z.object({
    kind: z.literal('water'),
    amount_ml: z.number().int().min(10).max(5000),
    logged_at: z.string().optional(),
  }),
  z.object({
    kind: z.literal('sleep'),
    sleep_start: z.string(),
    sleep_end: z.string(),
    duration_hours: z.number().min(0).max(24),
    quality_score: z.number().int().min(1).max(10).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  }),
]);

export const subjectCreateSchema = z.object({
  name: z.string().trim().min(1).max(140),
  code: z.string().trim().max(32).nullable().optional(),
  instructor: z.string().trim().max(100).nullable().optional(),
  semester: z.string().trim().max(40).nullable().optional(),
  target_hours_weekly: z.number().min(0).max(100).default(4),
  progress_percentage: z.number().int().min(0).max(100).default(0),
  schedule_summary: z.string().trim().max(240).nullable().optional(),
});

export const studySessionCreateSchema = z.object({
  subject_id: z.string().uuid().nullable().optional(),
  topic: z.string().trim().min(1).max(180),
  duration_minutes: z.number().int().min(1).max(1000),
  session_type: z.enum(['lecture', 'reading', 'practice', 'deep_work', 'revision']).default('deep_work'),
  focus_rating: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  studied_at: z.string().optional(),
});

export const examinationCreateSchema = z.object({
  subject_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(160),
  exam_type: z.enum(['quiz', 'midterm', 'final', 'assignment', 'lab', 'exam']).default('exam'),
  exam_date: z.string(),
  location: z.string().trim().max(120).nullable().optional(),
  syllabus: z.string().max(2000).nullable().optional(),
  status: z.enum(['upcoming', 'completed', 'graded', 'missed']).default('upcoming'),
  max_score: z.number().min(0).nullable().optional(),
  obtained_score: z.number().min(0).nullable().optional(),
});

export const jobApplicationCreateSchema = z.object({
  company: z.string().trim().min(1).max(140),
  role_title: z.string().trim().min(1).max(140),
  opportunity_type: z
    .enum(['internship', 'full_time', 'part_time', 'contract', 'fellowship'])
    .default('internship'),
  status: z
    .enum(['saved', 'applied', 'assessment', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn'])
    .default('applied'),
  source: z
    .enum(['manual', 'unstop', 'gmail', 'whatsapp', 'imported_file', 'referral'])
    .default('manual'),
  source_reference: z.string().trim().max(240).nullable().optional(),
  application_url: optionalSafeUrlSchema,
  applied_date: z.string().nullable().optional(),
  assessment_deadline: z.string().nullable().optional(),
  interview_at: z.string().nullable().optional(),
  resume_version: z.string().trim().max(80).nullable().optional(),
  compensation: z.string().trim().max(80).nullable().optional(),
  location: z.string().trim().max(100).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const transactionCreateSchema = z.object({
  tx_type: z.enum(['income', 'expense']),
  category: z.string().trim().min(1).max(60),
  amount: z.number().nonnegative().max(100000000),
  currency: z.string().trim().length(3).default('INR'),
  description: z.string().trim().min(1).max(200),
  merchant: z.string().trim().max(100).nullable().optional(),
  occurred_at: z.string().optional(),
});

export const budgetUpsertSchema = z.object({
  category: z.string().trim().min(1).max(60),
  month_key: z.string().regex(/^\d{4}-\d{2}$/),
  monthly_limit: z.number().nonnegative().max(100000000),
  currency: z.string().trim().length(3).default('INR'),
});

export const goalCreateSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(1500).nullable().optional(),
  horizon: z.enum(['daily', 'weekly', 'monthly', 'long_term']).default('monthly'),
  category: z.string().trim().min(1).max(60).default('Personal'),
  target_value: z.number().positive().default(100),
  current_value: z.number().nonnegative().default(0),
  unit: z.string().trim().min(1).max(24).default('%'),
  target_date: z.string().nullable().optional(),
});

export const habitCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(600).nullable().optional(),
  category: z.string().trim().min(1).max(60).default('Personal'),
  frequency: z.enum(['daily', 'weekly']).default('daily'),
  target_count: z.number().int().min(1).max(50).default(1),
});

export const calendarEventCreateSchema = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().max(2000).nullable().optional(),
  category: z.string().trim().min(1).max(60).default('General'),
  start_at: z.string(),
  end_at: z.string(),
  all_day: z.boolean().default(false),
  location: z.string().trim().max(180).nullable().optional(),
});

export const reminderCreateSchema = z.object({
  title: z.string().trim().min(1).max(180),
  message: z.string().max(1000).nullable().optional(),
  remind_at: z.string(),
  channel: z.enum(['in_app', 'push', 'email']).default('in_app'),
  entity_type: z.string().nullable().optional(),
  entity_id: z.string().uuid().nullable().optional(),
});

export const messageIngestSchema = z.object({
  provider: z.enum([
    'gmail',
    'unstop',
    'whatsapp_notification',
    'whatsapp_share',
    'whatsapp_business',
    'google_calendar',
    'github',
    'manual_import',
  ]),
  external_id: z.string().trim().min(1).max(240).optional(),
  sender_name: z.string().trim().min(1).max(140),
  sender_handle: z.string().trim().max(140).nullable().optional(),
  subject: z.string().trim().min(1).max(260),
  body_text: z.string().trim().min(1).max(20000),
  received_at: z.string().optional(),
  source_url: optionalSafeUrlSchema,
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approve', 'edit', 'reject']),
  action_type: z
    .enum([
      'create_task',
      'create_reminder',
      'add_hackathon',
      'add_project_update',
      'add_calendar_event',
      'add_career_opportunity',
    ])
    .optional(),
  edited_payload: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Strip untrusted delimiter tags and control characters from external messages
 * before rule-based parsing and storage.
 */
export function sanitizeUntrustedText(raw: string, maxLength = 4000): string {
  return raw
    .replace(/<\/?untrusted_external_content>/gi, '[filtered-tag]')
    .replace(/<\/?system>/gi, '[filtered-tag]')
    .replace(/\u0000/g, '')
    .slice(0, maxLength)
    .trim();
}
