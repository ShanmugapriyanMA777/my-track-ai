export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'cancelled';

export type HackathonStatus =
  | 'interested'
  | 'registration_pending'
  | 'registered'
  | 'team_formation'
  | 'idea_development'
  | 'development'
  | 'submission_pending'
  | 'submitted'
  | 'shortlisted'
  | 'finalist'
  | 'winner'
  | 'completed'
  | 'rejected';

export type ProjectStatus =
  | 'idea'
  | 'planning'
  | 'development'
  | 'testing'
  | 'completed'
  | 'on_hold'
  | 'archived';

export type IntegrationProvider =
  | 'gmail'
  | 'unstop'
  | 'whatsapp'
  | 'google_calendar'
  | 'github';

export type ConnectionStatus =
  | 'not_connected'
  | 'connecting'
  | 'connected'
  | 'syncing'
  | 'failed'
  | 'permission_expired'
  | 'disconnected';

export type InboxProvider =
  | 'gmail'
  | 'unstop'
  | 'whatsapp_notification'
  | 'whatsapp_share'
  | 'whatsapp_business'
  | 'google_calendar'
  | 'github'
  | 'manual_import';

export type InboxCategory =
  | 'hackathons'
  | 'projects'
  | 'deadlines'
  | 'career'
  | 'education'
  | 'personal'
  | 'important';

export type ApprovalStatus = 'pending' | 'approved' | 'edited' | 'rejected';

export type SuggestedActionType =
  | 'create_task'
  | 'create_reminder'
  | 'add_hackathon'
  | 'add_project_update'
  | 'add_calendar_event'
  | 'add_career_opportunity';

export type OpportunitySourceType =
  | 'official_api'
  | 'gmail_extraction'
  | 'imported_file'
  | 'manual_entry'
  | 'whatsapp_notification'
  | 'whatsapp_share';

export type JobStatus =
  | 'saved'
  | 'applied'
  | 'assessment'
  | 'interviewing'
  | 'offer'
  | 'accepted'
  | 'rejected'
  | 'withdrawn';

export type GoalHorizon = 'daily' | 'weekly' | 'monthly' | 'long_term';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  bio: string | null;
  role_title: string | null;
  timezone: string;
  onboarding_completed: boolean;
  health_privacy_locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  id: string;
  user_id: string;
  timezone: string;
  currency: string;
  daily_focus_target_minutes: number;
  daily_water_target_ml: number;
  daily_sleep_target_hours: number;
  morning_briefing_time: string;
  evening_summary_time: string;
  dashboard_layout: string[];
  rule_auto_extract: boolean;
  require_approval_for_mutations: boolean;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  category: string;
  due_at: string | null;
  reminder_at: string | null;
  is_recurring: boolean;
  recurrence_rule: string | null;
  time_block_start: string | null;
  time_block_end: string | null;
  estimated_minutes: number | null;
  progress_percentage: number;
  depends_on_task_id: string | null;
  project_id: string | null;
  hackathon_id: string | null;
  source_provider: string | null;
  source_reference: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Routine {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  time_of_day: 'morning' | 'afternoon' | 'evening' | 'custom';
  days_of_week: number[];
  is_active: boolean;
  items?: RoutineItem[];
  created_at: string;
  updated_at: string;
}

export interface RoutineItem {
  id: string;
  user_id: string;
  routine_id: string;
  title: string;
  duration_minutes: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface CalendarEvent {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  start_at: string;
  end_at: string;
  all_day: boolean;
  location: string | null;
  provider: 'manual' | 'google_calendar' | 'gmail' | 'unstop' | 'whatsapp';
  external_event_id: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Hackathon {
  id: string;
  user_id: string;
  name: string;
  organizer: string;
  platform_source: 'manual' | 'unstop' | 'gmail' | 'whatsapp' | 'imported_file' | 'official_api';
  source_reference: string | null;
  registration_date: string | null;
  submission_deadline: string | null;
  presentation_date: string | null;
  current_round: string | null;
  status: HackathonStatus;
  problem_statement: string | null;
  project_title: string | null;
  team_name: string | null;
  event_url: string | null;
  result_status: string | null;
  notes: string | null;
  pitch_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface HackathonRegistration {
  id: string;
  user_id: string;
  hackathon_id: string;
  registration_status: 'pending' | 'confirmed' | 'waitlisted' | 'cancelled';
  registration_code: string | null;
  registered_email: string | null;
  registered_at: string | null;
  confirmation_source: string | null;
  created_at: string;
  updated_at: string;
}

export interface HackathonMember {
  id: string;
  user_id: string;
  hackathon_id: string;
  member_name: string;
  member_email: string | null;
  role: string;
  is_leader: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface HackathonRound {
  id: string;
  user_id: string;
  hackathon_id: string;
  round_number: number;
  title: string;
  requirements: string | null;
  deadline: string | null;
  status: 'upcoming' | 'in_progress' | 'submitted' | 'cleared' | 'eliminated';
  checklist: ChecklistItem[];
  created_at: string;
  updated_at: string;
}

export interface HackathonSubmission {
  id: string;
  user_id: string;
  hackathon_id: string;
  round_id: string | null;
  title: string;
  repo_url: string | null;
  demo_url: string | null;
  deck_url: string | null;
  video_url: string | null;
  document_path: string | null;
  submitted_at: string | null;
  checklist_completed: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface HackathonAchievement {
  id: string;
  user_id: string;
  hackathon_id: string;
  title: string;
  award_rank: string | null;
  prize_details: string | null;
  certificate_url: string | null;
  issued_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  category: string;
  status: ProjectStatus;
  objectives: string | null;
  tech_stack: string[];
  progress_percentage: number;
  github_repo_url: string | null;
  live_url: string | null;
  documentation_md: string | null;
  target_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  user_id: string;
  project_id: string;
  member_name: string;
  member_email: string | null;
  role: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMilestone {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  is_completed: boolean;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectTask {
  id: string;
  user_id: string;
  project_id: string;
  milestone_id: string | null;
  title: string;
  description: string | null;
  assignee_name: string | null;
  priority: TaskPriority;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectResource {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  resource_type: 'link' | 'document' | 'repo' | 'design' | 'dataset';
  url: string | null;
  storage_path: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectUpdate {
  id: string;
  user_id: string;
  project_id: string;
  source: 'manual' | 'github' | 'inbox_approval' | 'ai';
  title: string;
  details: string | null;
  external_ref: string | null;
  occurred_at: string;
  created_at: string;
}

export interface HealthLog {
  id: string;
  user_id: string;
  logged_date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  resting_hr: number | null;
  mood_score: number | null;
  energy_score: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface NutritionLog {
  id: string;
  user_id: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  food_name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  logged_at: string;
  created_at: string;
}

export interface WaterLog {
  id: string;
  user_id: string;
  amount_ml: number;
  logged_at: string;
  created_at: string;
}

export interface Workout {
  id: string;
  user_id: string;
  title: string;
  workout_type: string;
  duration_minutes: number;
  calories_burned: number | null;
  intensity: 'light' | 'moderate' | 'vigorous';
  exercises: Array<{ name: string; sets?: number; reps?: number; weight_kg?: number }>;
  performed_at: string;
  notes: string | null;
  created_at: string;
}

export interface SleepLog {
  id: string;
  user_id: string;
  sleep_start: string;
  sleep_end: string;
  duration_hours: number;
  quality_score: number | null;
  notes: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  logged_date: string;
  steps: number;
  active_minutes: number;
  distance_km: number;
  active_calories: number;
  source: string;
  created_at: string;
}

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  code: string | null;
  instructor: string | null;
  semester: string | null;
  target_hours_weekly: number;
  progress_percentage: number;
  schedule_summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: string;
  user_id: string;
  subject_id: string | null;
  topic: string;
  duration_minutes: number;
  session_type: 'lecture' | 'reading' | 'practice' | 'deep_work' | 'revision';
  focus_rating: number | null;
  notes: string | null;
  studied_at: string;
  created_at: string;
}

export interface Examination {
  id: string;
  user_id: string;
  subject_id: string | null;
  title: string;
  exam_type: 'quiz' | 'midterm' | 'final' | 'assignment' | 'lab' | 'exam';
  exam_date: string;
  location: string | null;
  syllabus: string | null;
  status: 'upcoming' | 'completed' | 'graded' | 'missed';
  max_score: number | null;
  obtained_score: number | null;
  created_at: string;
  updated_at: string;
}

export interface LearningResource {
  id: string;
  user_id: string;
  subject_id: string | null;
  title: string;
  resource_type: 'course' | 'book' | 'paper' | 'video' | 'notes' | 'link';
  url: string | null;
  progress_percentage: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Certification {
  id: string;
  user_id: string;
  title: string;
  issuer: string;
  credential_id: string | null;
  credential_url: string | null;
  certificate_path: string | null;
  issued_date: string | null;
  expiry_date: string | null;
  status: 'in_progress' | 'earned' | 'expired';
  created_at: string;
  updated_at: string;
}

export interface JobApplication {
  id: string;
  user_id: string;
  company: string;
  role_title: string;
  opportunity_type: 'internship' | 'full_time' | 'part_time' | 'contract' | 'fellowship';
  status: JobStatus;
  source: 'manual' | 'unstop' | 'gmail' | 'whatsapp' | 'imported_file' | 'referral';
  source_reference: string | null;
  application_url: string | null;
  applied_date: string | null;
  assessment_deadline: string | null;
  interview_at: string | null;
  resume_version: string | null;
  compensation: string | null;
  location: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CareerAchievement {
  id: string;
  user_id: string;
  title: string;
  category: string;
  organization: string | null;
  achieved_date: string | null;
  description: string | null;
  certificate_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  tx_type: 'income' | 'expense';
  category: string;
  amount: number;
  currency: string;
  description: string;
  merchant: string | null;
  occurred_at: string;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string;
  user_id: string;
  category: string;
  month_key: string;
  monthly_limit: number;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  target_date: string | null;
  status: 'active' | 'completed' | 'paused';
  created_at: string;
  updated_at: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  name: string;
  category: string;
  amount: number;
  currency: string;
  billing_cycle: 'weekly' | 'monthly' | 'yearly';
  next_renewal_date: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  horizon: GoalHorizon;
  category: string;
  target_value: number;
  current_value: number;
  unit: string;
  target_date: string | null;
  status: 'active' | 'completed' | 'paused' | 'archived';
  milestones: Array<{ id: string; title: string; done: boolean }>;
  created_at: string;
  updated_at: string;
}

export interface Habit {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  frequency: 'daily' | 'weekly';
  target_count: number;
  current_streak: number;
  best_streak: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitLog {
  id: string;
  user_id: string;
  habit_id: string;
  log_date: string;
  completed_count: number;
  notes: string | null;
  created_at: string;
}

export interface Reminder {
  id: string;
  user_id: string;
  title: string;
  message: string | null;
  remind_at: string;
  status: 'scheduled' | 'sent' | 'dismissed' | 'snoozed';
  channel: 'in_app' | 'push' | 'email';
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface IntegrationConnection {
  id: string;
  user_id: string;
  provider: IntegrationProvider;
  sub_mode: string;
  status: ConnectionStatus;
  account_email: string | null;
  account_name: string | null;
  external_account_id: string | null;
  scopes: string[];
  last_synced_at: string | null;
  last_error: string | null;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface IntegrationSyncLog {
  id: string;
  user_id: string;
  connection_id: string | null;
  provider: string;
  status: 'started' | 'succeeded' | 'partial' | 'failed';
  items_fetched: number;
  items_created: number;
  duplicates_skipped: number;
  conflicts_flagged: number;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface ImportedMessage {
  id: string;
  user_id: string;
  connection_id: string | null;
  provider: InboxProvider;
  external_id: string;
  dedup_hash: string;
  sender_name: string;
  sender_handle: string | null;
  subject: string;
  body_preview: string;
  raw_excerpt: string | null;
  received_at: string;
  category: InboxCategory;
  extracted_summary: string | null;
  confidence_score: number;
  is_read: boolean;
  is_important: boolean;
  triage_status: ApprovalStatus;
  conflict_detected: boolean;
  conflict_details: {
    existing_title?: string;
    existing_date?: string;
    incoming_date?: string;
    message?: string;
  } | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationApproval {
  id: string;
  user_id: string;
  message_id: string | null;
  action_type: SuggestedActionType;
  title: string;
  summary: string;
  proposed_payload: Record<string, unknown>;
  conflict_warning: string | null;
  confidence_score: number;
  status: ApprovalStatus;
  reviewed_at: string | null;
  created_entity_type: string | null;
  created_entity_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExtractedOpportunity {
  id: string;
  user_id: string;
  message_id: string | null;
  opportunity_type: 'hackathon' | 'competition' | 'challenge' | 'internship' | 'job' | 'project_invite' | 'exam';
  title: string;
  organization: string | null;
  source_type: OpportunitySourceType;
  deadline_at: string | null;
  event_url: string | null;
  submission_url: string | null;
  dedup_hash: string;
  status: 'suggested' | 'approved' | 'rejected' | 'merged';
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationAlert {
  id: string;
  category: string;
  title: string;
  summary: string;
  severity: 'info' | 'attention' | 'positive';
  action_label: string | null;
  action_href: string | null;
  created_at: string;
}

export interface ActivityEvent {
  id: string;
  user_id: string;
  module: string;
  event_type: string;
  title: string;
  description: string | null;
  entity_id: string | null;
  occurred_at: string;
  created_at: string;
}

export interface AutomationRule {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  trigger_source: string;
  condition_json: Record<string, unknown>;
  action_type: string;
  requires_approval: boolean;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AutomationRun {
  id: string;
  user_id: string;
  rule_id: string | null;
  trigger_source: string;
  status: 'pending_approval' | 'executed' | 'skipped' | 'failed';
  input_summary: string | null;
  result_summary: string | null;
  error_message: string | null;
  executed_at: string;
  created_at: string;
}

export interface DashboardSnapshot {
  profile: Profile | null;
  preferences: UserPreferences | null;
  productivityScore: number;
  tasksCompletedToday: number;
  tasksPending: number;
  todaySchedule: CalendarEvent[];
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    due_at: string;
    source_module: 'task' | 'hackathon' | 'exam' | 'career';
    status: string;
  }>;
  activeHackathons: Hackathon[];
  activeProjects: Project[];
  goalsSummary: {
    activeCount: number;
    averageProgressPct: number;
    items: Goal[];
  };
  healthSummary: {
    isLocked: boolean;
    latestWeightKg: number | null;
    todayWaterMl: number;
    waterTargetMl: number;
    lastSleepHours: number | null;
    workoutsThisWeek: number;
  };
  recentActivities: ActivityEvent[];
  alerts: AutomationAlert[];
  pendingApprovalsCount: number;
  upcomingReminders: Reminder[];
  overdueTasksCount: number;
  dailyCompletionRatePct: number;
}
