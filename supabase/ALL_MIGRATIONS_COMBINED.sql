-- ============================================================================
-- MyTrack AI — Combined Idempotent Database Setup (Migrations 0001 to 0009)
-- Safe to execute in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- >>> BEGIN 0001_extensions_and_helpers.sql >>>
-- ============================================================================
-- Migration 0001: Extensions & Shared Trigger Helpers
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- Automatically maintain updated_at timestamps in UTC
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- Helper function to automatically create profile & preferences on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, timezone)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'User'), '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'timezone', 'Asia/Kolkata')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id, timezone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'timezone', 'Asia/Kolkata')
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;
-- <<< END 0001_extensions_and_helpers.sql <<<

-- >>> BEGIN 0002_users_and_security.sql >>>
-- ============================================================================
-- Migration 0002: User Management, Preferences, Devices, Audit & Activity
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  avatar_url text,
  bio text,
  role_title text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  onboarding_completed boolean NOT NULL DEFAULT false,
  health_privacy_locked boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  currency text NOT NULL DEFAULT 'INR',
  daily_focus_target_minutes integer NOT NULL DEFAULT 240 CHECK (daily_focus_target_minutes >= 0),
  daily_water_target_ml integer NOT NULL DEFAULT 2500 CHECK (daily_water_target_ml >= 0),
  daily_sleep_target_hours numeric(4,2) NOT NULL DEFAULT 7.50 CHECK (daily_sleep_target_hours >= 0),
  morning_briefing_time text NOT NULL DEFAULT '08:00',
  evening_summary_time text NOT NULL DEFAULT '21:00',
  dashboard_layout jsonb NOT NULL DEFAULT '["kpis","schedule","deadlines","hackathons","projects","inbox","health","insights"]'::jsonb,
  ai_auto_extract boolean NOT NULL DEFAULT true,
  require_approval_for_mutations boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at
  BEFORE UPDATE ON public.user_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.connected_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('gmail', 'unstop', 'whatsapp', 'google_calendar', 'github')),
  external_account_id text,
  account_label text,
  status text NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected', 'connecting', 'connected', 'syncing', 'failed', 'permission_expired', 'disconnected')),
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, provider, external_account_id)
);

CREATE INDEX IF NOT EXISTS idx_connected_accounts_user ON public.connected_accounts(user_id);

DROP TRIGGER IF EXISTS trg_connected_accounts_updated_at ON public.connected_accounts;
CREATE TRIGGER trg_connected_accounts_updated_at
  BEFORE UPDATE ON public.connected_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.notification_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('web', 'android', 'ios')),
  device_name text NOT NULL,
  push_token text NOT NULL,
  notification_listener_enabled boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, push_token)
);

CREATE INDEX IF NOT EXISTS idx_notification_devices_user ON public.notification_devices(user_id);

DROP TRIGGER IF EXISTS trg_notification_devices_updated_at ON public.notification_devices;
CREATE TRIGGER trg_notification_devices_updated_at
  BEFORE UPDATE ON public.notification_devices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor text NOT NULL DEFAULT 'user',
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON public.audit_logs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.activity_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module text NOT NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  description text,
  entity_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_activity_events_user_occurred ON public.activity_events(user_id, occurred_at DESC);
-- <<< END 0002_users_and_security.sql <<<

-- >>> BEGIN 0003_hackathons.sql >>>
-- ============================================================================
-- Migration 0003: Hackathon Management Module
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.hackathons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  organizer text NOT NULL,
  platform_source text NOT NULL DEFAULT 'manual' CHECK (platform_source IN ('manual', 'unstop', 'gmail', 'whatsapp', 'imported_file', 'official_api')),
  source_reference text,
  registration_date timestamptz,
  submission_deadline timestamptz,
  presentation_date timestamptz,
  current_round text DEFAULT 'Round 1',
  status text NOT NULL DEFAULT 'interested' CHECK (status IN (
    'interested', 'registration_pending', 'registered', 'team_formation',
    'idea_development', 'development', 'submission_pending', 'submitted',
    'shortlisted', 'finalist', 'winner', 'completed', 'rejected'
  )),
  problem_statement text,
  project_title text,
  team_name text,
  event_url text,
  result_status text,
  notes text,
  pitch_notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_hackathons_user_deadline ON public.hackathons(user_id, submission_deadline);
CREATE INDEX IF NOT EXISTS idx_hackathons_user_status ON public.hackathons(user_id, status);

DROP TRIGGER IF EXISTS trg_hackathons_updated_at ON public.hackathons;
CREATE TRIGGER trg_hackathons_updated_at
  BEFORE UPDATE ON public.hackathons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.hackathon_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  registration_status text NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending', 'confirmed', 'waitlisted', 'cancelled')),
  registration_code text,
  registered_email text,
  registered_at timestamptz,
  confirmation_source text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (hackathon_id)
);

CREATE INDEX IF NOT EXISTS idx_hackathon_registrations_user ON public.hackathon_registrations(user_id);

DROP TRIGGER IF EXISTS trg_hackathon_registrations_updated_at ON public.hackathon_registrations;
CREATE TRIGGER trg_hackathon_registrations_updated_at
  BEFORE UPDATE ON public.hackathon_registrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.hackathon_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  member_name text NOT NULL,
  member_email text,
  role text NOT NULL DEFAULT 'Member',
  is_leader boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_hackathon_members_hackathon ON public.hackathon_members(hackathon_id);

DROP TRIGGER IF EXISTS trg_hackathon_members_updated_at ON public.hackathon_members;
CREATE TRIGGER trg_hackathon_members_updated_at
  BEFORE UPDATE ON public.hackathon_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.hackathon_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  title text NOT NULL,
  requirements text,
  deadline timestamptz,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'in_progress', 'submitted', 'cleared', 'eliminated')),
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (hackathon_id, round_number)
);

CREATE INDEX IF NOT EXISTS idx_hackathon_rounds_hackathon ON public.hackathon_rounds(hackathon_id);

DROP TRIGGER IF EXISTS trg_hackathon_rounds_updated_at ON public.hackathon_rounds;
CREATE TRIGGER trg_hackathon_rounds_updated_at
  BEFORE UPDATE ON public.hackathon_rounds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.hackathon_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  round_id uuid REFERENCES public.hackathon_rounds(id) ON DELETE SET NULL,
  title text NOT NULL,
  repo_url text,
  demo_url text,
  deck_url text,
  video_url text,
  document_path text,
  submitted_at timestamptz,
  checklist_completed boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_hackathon_submissions_hackathon ON public.hackathon_submissions(hackathon_id);

DROP TRIGGER IF EXISTS trg_hackathon_submissions_updated_at ON public.hackathon_submissions;
CREATE TRIGGER trg_hackathon_submissions_updated_at
  BEFORE UPDATE ON public.hackathon_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.hackathon_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hackathon_id uuid NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  title text NOT NULL,
  award_rank text,
  prize_details text,
  certificate_url text,
  issued_at date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_hackathon_achievements_user ON public.hackathon_achievements(user_id);

DROP TRIGGER IF EXISTS trg_hackathon_achievements_updated_at ON public.hackathon_achievements;
CREATE TRIGGER trg_hackathon_achievements_updated_at
  BEFORE UPDATE ON public.hackathon_achievements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- <<< END 0003_hackathons.sql <<<

-- >>> BEGIN 0004_projects.sql >>>
-- ============================================================================
-- Migration 0004: Project Management Module
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'Engineering',
  status text NOT NULL DEFAULT 'planning' CHECK (status IN ('idea', 'planning', 'development', 'testing', 'completed', 'on_hold', 'archived')),
  objectives text,
  tech_stack text[] NOT NULL DEFAULT '{}',
  progress_percentage integer NOT NULL DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  github_repo_url text,
  live_url text,
  documentation_md text,
  target_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_projects_user_status ON public.projects(user_id, status);

DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  member_name text NOT NULL,
  member_email text,
  role text NOT NULL DEFAULT 'Contributor',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_project_members_project ON public.project_members(project_id);

DROP TRIGGER IF EXISTS trg_project_members_updated_at ON public.project_members;
CREATE TRIGGER trg_project_members_updated_at
  BEFORE UPDATE ON public.project_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  due_date date,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_project_milestones_project ON public.project_milestones(project_id);

DROP TRIGGER IF EXISTS trg_project_milestones_updated_at ON public.project_milestones;
CREATE TRIGGER trg_project_milestones_updated_at
  BEFORE UPDATE ON public.project_milestones
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.project_milestones(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  assignee_name text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
  due_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_project_tasks_project ON public.project_tasks(project_id);

DROP TRIGGER IF EXISTS trg_project_tasks_updated_at ON public.project_tasks;
CREATE TRIGGER trg_project_tasks_updated_at
  BEFORE UPDATE ON public.project_tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  resource_type text NOT NULL DEFAULT 'link' CHECK (resource_type IN ('link', 'document', 'repo', 'design', 'dataset')),
  url text,
  storage_path text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_project_resources_project ON public.project_resources(project_id);

DROP TRIGGER IF EXISTS trg_project_resources_updated_at ON public.project_resources;
CREATE TRIGGER trg_project_resources_updated_at
  BEFORE UPDATE ON public.project_resources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.project_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'github', 'inbox_approval', 'ai')),
  title text NOT NULL,
  details text,
  external_ref text,
  occurred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_project_updates_project_occurred ON public.project_updates(project_id, occurred_at DESC);
-- <<< END 0004_projects.sql <<<

-- >>> BEGIN 0005_daily_planner.sql >>>
-- ============================================================================
-- Migration 0005: Daily Planner, Tasks, Routines, Habits & Calendar
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'completed', 'cancelled')),
  category text NOT NULL DEFAULT 'General',
  due_at timestamptz,
  reminder_at timestamptz,
  is_recurring boolean NOT NULL DEFAULT false,
  recurrence_rule text,
  time_block_start timestamptz,
  time_block_end timestamptz,
  estimated_minutes integer CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0),
  progress_percentage integer NOT NULL DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  depends_on_task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  hackathon_id uuid REFERENCES public.hackathons(id) ON DELETE SET NULL,
  source_provider text DEFAULT 'manual',
  source_reference text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_tasks_user_status_due ON public.tasks(user_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_user_time_block ON public.tasks(user_id, time_block_start);

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  time_of_day text NOT NULL DEFAULT 'morning' CHECK (time_of_day IN ('morning', 'afternoon', 'evening', 'custom')),
  days_of_week integer[] NOT NULL DEFAULT '{1,2,3,4,5,6,0}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_routines_user ON public.routines(user_id);

DROP TRIGGER IF EXISTS trg_routines_updated_at ON public.routines;
CREATE TRIGGER trg_routines_updated_at
  BEFORE UPDATE ON public.routines
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.routine_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  routine_id uuid NOT NULL REFERENCES public.routines(id) ON DELETE CASCADE,
  title text NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 15 CHECK (duration_minutes > 0),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_routine_items_routine ON public.routine_items(routine_id);

DROP TRIGGER IF EXISTS trg_routine_items_updated_at ON public.routine_items;
CREATE TRIGGER trg_routine_items_updated_at
  BEFORE UPDATE ON public.routine_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'Personal',
  frequency text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily', 'weekly')),
  target_count integer NOT NULL DEFAULT 1 CHECK (target_count > 0),
  current_streak integer NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_habits_user ON public.habits(user_id);

DROP TRIGGER IF EXISTS trg_habits_updated_at ON public.habits;
CREATE TRIGGER trg_habits_updated_at
  BEFORE UPDATE ON public.habits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.habit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL REFERENCES public.habits(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  completed_count integer NOT NULL DEFAULT 1 CHECK (completed_count >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (habit_id, log_date)
);

CREATE INDEX IF NOT EXISTS idx_habit_logs_user_date ON public.habit_logs(user_id, log_date DESC);

CREATE TABLE IF NOT EXISTS public.time_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'Focus',
  title text NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  duration_minutes integer NOT NULL DEFAULT 0 CHECK (duration_minutes >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_time_sessions_user_started ON public.time_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'General',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  all_day boolean NOT NULL DEFAULT false,
  location text,
  provider text NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'google_calendar', 'gmail', 'unstop', 'whatsapp')),
  external_event_id text,
  source_url text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, provider, external_event_id)
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_start ON public.calendar_events(user_id, start_at);

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- <<< END 0005_daily_planner.sql <<<

-- >>> BEGIN 0006_health_education_career_finance.sql >>>
-- ============================================================================
-- Migration 0006: Health, Education, Career & Finance Modules
-- ============================================================================

-- ---------- HEALTH & FITNESS ----------
CREATE TABLE IF NOT EXISTS public.health_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  logged_date date NOT NULL DEFAULT CURRENT_DATE,
  weight_kg numeric(5,2) CHECK (weight_kg IS NULL OR weight_kg > 0),
  body_fat_pct numeric(4,1),
  resting_hr integer,
  mood_score integer CHECK (mood_score IS NULL OR (mood_score >= 1 AND mood_score <= 10)),
  energy_score integer CHECK (energy_score IS NULL OR (energy_score >= 1 AND energy_score <= 10)),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_health_logs_user_date ON public.health_logs(user_id, logged_date DESC);
DROP TRIGGER IF EXISTS trg_health_logs_updated_at ON public.health_logs;
CREATE TRIGGER trg_health_logs_updated_at BEFORE UPDATE ON public.health_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.nutrition_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meal_type text NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')),
  food_name text NOT NULL,
  calories integer NOT NULL DEFAULT 0 CHECK (calories >= 0),
  protein_g numeric(6,1) NOT NULL DEFAULT 0,
  carbs_g numeric(6,1) NOT NULL DEFAULT 0,
  fat_g numeric(6,1) NOT NULL DEFAULT 0,
  logged_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_nutrition_logs_user_logged ON public.nutrition_logs(user_id, logged_at DESC);

CREATE TABLE IF NOT EXISTS public.water_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_ml integer NOT NULL CHECK (amount_ml > 0),
  logged_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_water_logs_user_logged ON public.water_logs(user_id, logged_at DESC);

CREATE TABLE IF NOT EXISTS public.workouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  workout_type text NOT NULL DEFAULT 'Strength',
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  calories_burned integer CHECK (calories_burned IS NULL OR calories_burned >= 0),
  intensity text NOT NULL DEFAULT 'moderate' CHECK (intensity IN ('light', 'moderate', 'vigorous')),
  exercises jsonb NOT NULL DEFAULT '[]'::jsonb,
  performed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_workouts_user_performed ON public.workouts(user_id, performed_at DESC);

CREATE TABLE IF NOT EXISTS public.sleep_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sleep_start timestamptz NOT NULL,
  sleep_end timestamptz NOT NULL,
  duration_hours numeric(4,2) NOT NULL CHECK (duration_hours >= 0 AND duration_hours <= 24),
  quality_score integer CHECK (quality_score IS NULL OR (quality_score >= 1 AND quality_score <= 10)),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sleep_logs_user_end ON public.sleep_logs(user_id, sleep_end DESC);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  logged_date date NOT NULL DEFAULT CURRENT_DATE,
  steps integer NOT NULL DEFAULT 0 CHECK (steps >= 0),
  active_minutes integer NOT NULL DEFAULT 0 CHECK (active_minutes >= 0),
  distance_km numeric(6,2) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  active_calories integer NOT NULL DEFAULT 0 CHECK (active_calories >= 0),
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, logged_date, source)
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date ON public.activity_logs(user_id, logged_date DESC);

-- ---------- EDUCATION MANAGEMENT ----------
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  instructor text,
  semester text,
  target_hours_weekly numeric(5,1) NOT NULL DEFAULT 4.0,
  progress_percentage integer NOT NULL DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  schedule_summary text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_subjects_user ON public.subjects(user_id);
DROP TRIGGER IF EXISTS trg_subjects_updated_at ON public.subjects;
CREATE TRIGGER trg_subjects_updated_at BEFORE UPDATE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  topic text NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  session_type text NOT NULL DEFAULT 'deep_work' CHECK (session_type IN ('lecture', 'reading', 'practice', 'deep_work', 'revision')),
  focus_rating integer CHECK (focus_rating IS NULL OR (focus_rating >= 1 AND focus_rating <= 5)),
  notes text,
  studied_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_study_sessions_user_studied ON public.study_sessions(user_id, studied_at DESC);

CREATE TABLE IF NOT EXISTS public.examinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL,
  exam_type text NOT NULL DEFAULT 'exam' CHECK (exam_type IN ('quiz', 'midterm', 'final', 'assignment', 'lab', 'exam')),
  exam_date timestamptz NOT NULL,
  location text,
  syllabus text,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'graded', 'missed')),
  max_score numeric(6,2),
  obtained_score numeric(6,2),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_examinations_user_date ON public.examinations(user_id, exam_date);
DROP TRIGGER IF EXISTS trg_examinations_updated_at ON public.examinations;
CREATE TRIGGER trg_examinations_updated_at BEFORE UPDATE ON public.examinations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.learning_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL,
  resource_type text NOT NULL DEFAULT 'course' CHECK (resource_type IN ('course', 'book', 'paper', 'video', 'notes', 'link')),
  url text,
  progress_percentage integer NOT NULL DEFAULT 0 CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_learning_resources_user ON public.learning_resources(user_id);
DROP TRIGGER IF EXISTS trg_learning_resources_updated_at ON public.learning_resources;
CREATE TRIGGER trg_learning_resources_updated_at BEFORE UPDATE ON public.learning_resources FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.certifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  issuer text NOT NULL,
  credential_id text,
  credential_url text,
  certificate_path text,
  issued_date date,
  expiry_date date,
  status text NOT NULL DEFAULT 'earned' CHECK (status IN ('in_progress', 'earned', 'expired')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_certifications_user ON public.certifications(user_id);
DROP TRIGGER IF EXISTS trg_certifications_updated_at ON public.certifications;
CREATE TRIGGER trg_certifications_updated_at BEFORE UPDATE ON public.certifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- CAREER MANAGEMENT ----------
CREATE TABLE IF NOT EXISTS public.job_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company text NOT NULL,
  role_title text NOT NULL,
  opportunity_type text NOT NULL DEFAULT 'internship' CHECK (opportunity_type IN ('internship', 'full_time', 'part_time', 'contract', 'fellowship')),
  status text NOT NULL DEFAULT 'applied' CHECK (status IN ('saved', 'applied', 'assessment', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'unstop', 'gmail', 'whatsapp', 'imported_file', 'referral')),
  source_reference text,
  application_url text,
  applied_date date,
  assessment_deadline timestamptz,
  interview_at timestamptz,
  resume_version text,
  compensation text,
  location text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_job_applications_user_status ON public.job_applications(user_id, status);
DROP TRIGGER IF EXISTS trg_job_applications_updated_at ON public.job_applications;
CREATE TRIGGER trg_job_applications_updated_at BEFORE UPDATE ON public.job_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.career_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Award',
  organization text,
  achieved_date date,
  description text,
  certificate_url text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_career_achievements_user ON public.career_achievements(user_id);
DROP TRIGGER IF EXISTS trg_career_achievements_updated_at ON public.career_achievements;
CREATE TRIGGER trg_career_achievements_updated_at BEFORE UPDATE ON public.career_achievements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- FINANCE MANAGEMENT ----------
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tx_type text NOT NULL CHECK (tx_type IN ('income', 'expense')),
  category text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  description text NOT NULL,
  merchant text,
  occurred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_occurred ON public.transactions(user_id, occurred_at DESC);
DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL,
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  monthly_limit numeric(12,2) NOT NULL CHECK (monthly_limit >= 0),
  currency text NOT NULL DEFAULT 'INR',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, category, month_key)
);

CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON public.budgets(user_id, month_key);
DROP TRIGGER IF EXISTS trg_budgets_updated_at ON public.budgets;
CREATE TRIGGER trg_budgets_updated_at BEFORE UPDATE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.savings_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  target_amount numeric(12,2) NOT NULL CHECK (target_amount > 0),
  current_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  target_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_savings_goals_user ON public.savings_goals(user_id);
DROP TRIGGER IF EXISTS trg_savings_goals_updated_at ON public.savings_goals;
CREATE TRIGGER trg_savings_goals_updated_at BEFORE UPDATE ON public.savings_goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Software',
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'INR',
  billing_cycle text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('weekly', 'monthly', 'yearly')),
  next_renewal_date date NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON public.subscriptions(user_id);
DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
-- <<< END 0006_health_education_career_finance.sql <<<

-- >>> BEGIN 0007_goals_ai_integrations_automation.sql >>>
-- ============================================================================
-- Migration 0007: Goals, Reminders, AI Engine, Integrations & Automation
-- ============================================================================

-- ---------- GOALS & REMINDERS ----------
CREATE TABLE IF NOT EXISTS public.goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  horizon text NOT NULL DEFAULT 'monthly' CHECK (horizon IN ('daily', 'weekly', 'monthly', 'long_term')),
  category text NOT NULL DEFAULT 'Personal',
  target_value numeric(12,2) NOT NULL DEFAULT 100 CHECK (target_value > 0),
  current_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (current_value >= 0),
  unit text NOT NULL DEFAULT '%',
  target_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'archived')),
  milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_goals_user_status ON public.goals(user_id, status);
DROP TRIGGER IF EXISTS trg_goals_updated_at ON public.goals;
CREATE TRIGGER trg_goals_updated_at BEFORE UPDATE ON public.goals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.goal_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  recorded_value numeric(12,2) NOT NULL,
  note text,
  recorded_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_goal_progress_goal ON public.goal_progress(goal_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text,
  remind_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'dismissed', 'snoozed')),
  channel text NOT NULL DEFAULT 'in_app' CHECK (channel IN ('in_app', 'push', 'email')),
  entity_type text,
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_reminders_user_time ON public.reminders(user_id, remind_at);
DROP TRIGGER IF EXISTS trg_reminders_updated_at ON public.reminders;
CREATE TRIGGER trg_reminders_updated_at BEFORE UPDATE ON public.reminders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- AUTOMATION ENGINE ----------
CREATE TABLE IF NOT EXISTS public.automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  trigger_source text NOT NULL CHECK (trigger_source IN ('gmail', 'unstop', 'whatsapp', 'github', 'google_calendar', 'daily_schedule', 'weekly_schedule', 'manual_import')),
  condition_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  action_type text NOT NULL CHECK (action_type IN ('create_task', 'create_reminder', 'suggest_hackathon', 'suggest_career', 'suggest_project_update', 'generate_briefing', 'generate_report')),
  requires_approval boolean NOT NULL DEFAULT true,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_user ON public.automation_rules(user_id);
DROP TRIGGER IF EXISTS trg_automation_rules_updated_at ON public.automation_rules;
CREATE TRIGGER trg_automation_rules_updated_at BEFORE UPDATE ON public.automation_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rule_id uuid REFERENCES public.automation_rules(id) ON DELETE SET NULL,
  trigger_source text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending_approval', 'executed', 'skipped', 'failed')),
  input_summary text,
  result_summary text,
  error_message text,
  executed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_user_executed ON public.automation_runs(user_id, executed_at DESC);

-- ---------- AI ASSISTANT & VECTOR RAG ----------
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New Conversation',
  context_scope text NOT NULL DEFAULT 'all',
  last_message_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_conversations_user ON public.ai_conversations(user_id, last_message_at DESC);
DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content text NOT NULL,
  tool_calls jsonb NOT NULL DEFAULT '[]'::jsonb,
  tool_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation ON public.ai_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.ai_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'attention', 'positive')),
  action_label text,
  action_href text,
  is_dismissed boolean NOT NULL DEFAULT false,
  generated_for_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_insights_user_date ON public.ai_insights(user_id, generated_for_date DESC);

CREATE TABLE IF NOT EXISTS public.ai_embeddings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  content_chunk text NOT NULL,
  embedding vector(1536),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_ai_embeddings_user ON public.ai_embeddings(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_embeddings_vector ON public.ai_embeddings USING hnsw (embedding vector_cosine_ops);
DROP TRIGGER IF EXISTS trg_ai_embeddings_updated_at ON public.ai_embeddings;
CREATE TRIGGER trg_ai_embeddings_updated_at BEFORE UPDATE ON public.ai_embeddings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------- INTEGRATIONS & UNIFIED COMMUNICATION INBOX ----------
CREATE TABLE IF NOT EXISTS public.integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('gmail', 'unstop', 'whatsapp', 'google_calendar', 'github')),
  sub_mode text NOT NULL DEFAULT 'standard',
  status text NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected', 'connecting', 'connected', 'syncing', 'failed', 'permission_expired', 'disconnected')),
  account_email text,
  account_name text,
  external_account_id text,
  -- Encrypted at application layer (AES-256-GCM). Never returned to client views.
  encrypted_access_token text,
  encrypted_refresh_token text,
  token_expires_at timestamptz,
  scopes text[] NOT NULL DEFAULT '{}',
  last_synced_at timestamptz,
  last_error text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, provider, sub_mode)
);

CREATE INDEX IF NOT EXISTS idx_integration_connections_user ON public.integration_connections(user_id);
DROP TRIGGER IF EXISTS trg_integration_connections_updated_at ON public.integration_connections;
CREATE TRIGGER trg_integration_connections_updated_at BEFORE UPDATE ON public.integration_connections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.sync_cursors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  cursor_key text NOT NULL,
  cursor_value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (connection_id, cursor_key)
);

CREATE TABLE IF NOT EXISTS public.integration_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  permission_key text NOT NULL,
  description text,
  is_granted boolean NOT NULL DEFAULT false,
  granted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (connection_id, permission_key)
);

DROP TRIGGER IF EXISTS trg_integration_permissions_updated_at ON public.integration_permissions;
CREATE TRIGGER trg_integration_permissions_updated_at BEFORE UPDATE ON public.integration_permissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.imported_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.integration_connections(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('gmail', 'unstop', 'whatsapp_notification', 'whatsapp_share', 'whatsapp_business', 'google_calendar', 'github', 'manual_import')),
  external_id text NOT NULL,
  dedup_hash text NOT NULL,
  sender_name text NOT NULL,
  sender_handle text,
  subject text NOT NULL,
  body_preview text NOT NULL,
  raw_excerpt text,
  received_at timestamptz NOT NULL,
  category text NOT NULL DEFAULT 'personal' CHECK (category IN ('hackathons', 'projects', 'deadlines', 'career', 'education', 'personal', 'important')),
  ai_summary text,
  confidence_score numeric(4,3) NOT NULL DEFAULT 0.000 CHECK (confidence_score >= 0 AND confidence_score <= 1),
  is_read boolean NOT NULL DEFAULT false,
  is_important boolean NOT NULL DEFAULT false,
  triage_status text NOT NULL DEFAULT 'pending' CHECK (triage_status IN ('pending', 'approved', 'edited', 'rejected')),
  conflict_detected boolean NOT NULL DEFAULT false,
  conflict_details jsonb,
  source_url text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, provider, external_id),
  UNIQUE (user_id, dedup_hash)
);

CREATE INDEX IF NOT EXISTS idx_imported_messages_user_received ON public.imported_messages(user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_imported_messages_user_category ON public.imported_messages(user_id, category, triage_status);
DROP TRIGGER IF EXISTS trg_imported_messages_updated_at ON public.imported_messages;
CREATE TRIGGER trg_imported_messages_updated_at BEFORE UPDATE ON public.imported_messages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.extracted_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.imported_messages(id) ON DELETE CASCADE,
  opportunity_type text NOT NULL CHECK (opportunity_type IN ('hackathon', 'competition', 'challenge', 'internship', 'job', 'project_invite', 'exam')),
  title text NOT NULL,
  organization text,
  source_type text NOT NULL CHECK (source_type IN ('official_api', 'gmail_extraction', 'imported_file', 'manual_entry', 'whatsapp_notification', 'whatsapp_share')),
  deadline_at timestamptz,
  event_url text,
  submission_url text,
  dedup_hash text NOT NULL,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'approved', 'rejected', 'merged')),
  linked_entity_type text,
  linked_entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (user_id, dedup_hash)
);

CREATE INDEX IF NOT EXISTS idx_extracted_opportunities_user ON public.extracted_opportunities(user_id, status);
DROP TRIGGER IF EXISTS trg_extracted_opportunities_updated_at ON public.extracted_opportunities;
CREATE TRIGGER trg_extracted_opportunities_updated_at BEFORE UPDATE ON public.extracted_opportunities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.extracted_deadlines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.imported_messages(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_name text NOT NULL,
  title text NOT NULL,
  deadline_at timestamptz NOT NULL,
  has_conflict boolean NOT NULL DEFAULT false,
  conflict_with_deadline_at timestamptz,
  conflict_note text,
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_extracted_deadlines_user ON public.extracted_deadlines(user_id, deadline_at);

CREATE TABLE IF NOT EXISTS public.extracted_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.imported_messages(id) ON DELETE CASCADE,
  action_type text NOT NULL CHECK (action_type IN ('create_task', 'create_reminder', 'add_hackathon', 'add_project_update', 'add_calendar_event', 'add_career_opportunity')),
  suggested_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS trg_extracted_actions_updated_at ON public.extracted_actions;
CREATE TRIGGER trg_extracted_actions_updated_at BEFORE UPDATE ON public.extracted_actions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.source_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  provider text NOT NULL,
  external_id text,
  source_url text,
  imported_message_id uuid REFERENCES public.imported_messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_source_links_entity ON public.source_links(user_id, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS public.automation_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.imported_messages(id) ON DELETE CASCADE,
  action_type text NOT NULL CHECK (action_type IN ('create_task', 'create_reminder', 'add_hackathon', 'add_project_update', 'add_calendar_event', 'add_career_opportunity')),
  title text NOT NULL,
  summary text NOT NULL,
  proposed_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  conflict_warning text,
  confidence_score numeric(4,3) NOT NULL DEFAULT 0.000,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'edited', 'rejected')),
  reviewed_at timestamptz,
  created_entity_type text,
  created_entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_automation_approvals_user_status ON public.automation_approvals(user_id, status);
DROP TRIGGER IF EXISTS trg_automation_approvals_updated_at ON public.automation_approvals;
CREATE TRIGGER trg_automation_approvals_updated_at BEFORE UPDATE ON public.automation_approvals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.integration_sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.integration_connections(id) ON DELETE SET NULL,
  provider text NOT NULL,
  status text NOT NULL CHECK (status IN ('started', 'succeeded', 'partial', 'failed')),
  items_fetched integer NOT NULL DEFAULT 0,
  items_created integer NOT NULL DEFAULT 0,
  duplicates_skipped integer NOT NULL DEFAULT 0,
  conflicts_flagged integer NOT NULL DEFAULT 0,
  error_message text,
  started_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_integration_sync_logs_user ON public.integration_sync_logs(user_id, started_at DESC);
-- <<< END 0007_goals_ai_integrations_automation.sql <<<

-- >>> BEGIN 0008_rls_and_storage.sql >>>
-- ============================================================================
-- Migration 0008: Row Level Security (RLS), Vector Search RPC & Storage
-- ============================================================================

-- 1. Profiles (id = auth.uid())
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
CREATE POLICY profiles_delete_own ON public.profiles FOR DELETE USING (auth.uid() = id);

-- 2. Macro-free uniform owner RLS across all direct user-owned tables
DO $$
DECLARE
  tbl text;
  user_tables text[] := ARRAY[
    'user_preferences', 'connected_accounts', 'notification_devices', 'audit_logs', 'activity_events',
    'hackathons', 'projects', 'tasks', 'routines', 'habits', 'time_sessions', 'calendar_events',
    'health_logs', 'nutrition_logs', 'water_logs', 'workouts', 'sleep_logs', 'activity_logs',
    'subjects', 'study_sessions', 'examinations', 'learning_resources', 'certifications',
    'job_applications', 'career_achievements',
    'transactions', 'budgets', 'savings_goals', 'subscriptions',
    'goals', 'reminders', 'automation_rules', 'automation_runs',
    'ai_conversations', 'ai_insights', 'ai_embeddings',
    'integration_connections', 'imported_messages', 'extracted_opportunities',
    'extracted_deadlines', 'source_links', 'automation_approvals', 'integration_sync_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_insert_own ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_update_own ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_delete_own ON public.%I', tbl, tbl);

    EXECUTE format('CREATE POLICY %I_select_own ON public.%I FOR SELECT USING (auth.uid() = user_id)', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_insert_own ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id)', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_update_own ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_delete_own ON public.%I FOR DELETE USING (auth.uid() = user_id)', tbl, tbl);
  END LOOP;
END $$;

-- 3. Child tables: enforce BOTH auth.uid() = user_id AND parent ownership
ALTER TABLE public.hackathon_registrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hackathon_registrations_own ON public.hackathon_registrations;
CREATE POLICY hackathon_registrations_own ON public.hackathon_registrations FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hackathon_members_own ON public.hackathon_members;
CREATE POLICY hackathon_members_own ON public.hackathon_members FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_rounds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hackathon_rounds_own ON public.hackathon_rounds;
CREATE POLICY hackathon_rounds_own ON public.hackathon_rounds FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hackathon_submissions_own ON public.hackathon_submissions;
CREATE POLICY hackathon_submissions_own ON public.hackathon_submissions FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hackathon_achievements_own ON public.hackathon_achievements;
CREATE POLICY hackathon_achievements_own ON public.hackathon_achievements FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_members_own ON public.project_members;
CREATE POLICY project_members_own ON public.project_members FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_milestones_own ON public.project_milestones;
CREATE POLICY project_milestones_own ON public.project_milestones FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_tasks_own ON public.project_tasks;
CREATE POLICY project_tasks_own ON public.project_tasks FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_resources ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_resources_own ON public.project_resources;
CREATE POLICY project_resources_own ON public.project_resources FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_updates_own ON public.project_updates;
CREATE POLICY project_updates_own ON public.project_updates FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.routine_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS routine_items_own ON public.routine_items;
CREATE POLICY routine_items_own ON public.routine_items FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.routines r WHERE r.id = routine_id AND r.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.routines r WHERE r.id = routine_id AND r.user_id = auth.uid()));

ALTER TABLE public.habit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS habit_logs_own ON public.habit_logs;
CREATE POLICY habit_logs_own ON public.habit_logs FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.habits h WHERE h.id = habit_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.habits h WHERE h.id = habit_id AND h.user_id = auth.uid()));

ALTER TABLE public.goal_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS goal_progress_own ON public.goal_progress;
CREATE POLICY goal_progress_own ON public.goal_progress FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = auth.uid()));

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_messages_own ON public.ai_messages;
CREATE POLICY ai_messages_own ON public.ai_messages FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()));

ALTER TABLE public.sync_cursors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sync_cursors_own ON public.sync_cursors;
CREATE POLICY sync_cursors_own ON public.sync_cursors FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()));

ALTER TABLE public.integration_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS integration_permissions_own ON public.integration_permissions;
CREATE POLICY integration_permissions_own ON public.integration_permissions FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()));

ALTER TABLE public.extracted_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS extracted_actions_own ON public.extracted_actions;
CREATE POLICY extracted_actions_own ON public.extracted_actions FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.imported_messages im WHERE im.id = message_id AND im.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.imported_messages im WHERE im.id = message_id AND im.user_id = auth.uid()));

-- 4. Semantic Vector Search RPC (Strictly user-scoped)
CREATE OR REPLACE FUNCTION public.match_user_embeddings(
  query_embedding vector(1536),
  match_threshold float DEFAULT 0.72,
  match_count int DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  entity_type text,
  entity_id uuid,
  content_chunk text,
  metadata jsonb,
  similarity float
)
LANGUAGE sql
SECURITY INVOKER
AS $$
  SELECT
    e.id,
    e.entity_type,
    e.entity_id,
    e.content_chunk,
    e.metadata,
    1 - (e.embedding <=> query_embedding) AS similarity
  FROM public.ai_embeddings e
  WHERE e.user_id = auth.uid()
    AND e.embedding IS NOT NULL
    AND 1 - (e.embedding <=> query_embedding) > match_threshold
  ORDER BY e.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 5. Storage Buckets & Per-User Folder Policies
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', false),
  ('certificates', 'certificates', false),
  ('project-resources', 'project-resources', false),
  ('exports', 'exports', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS storage_user_objects_select ON storage.objects;
CREATE POLICY storage_user_objects_select ON storage.objects FOR SELECT
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_user_objects_insert ON storage.objects;
CREATE POLICY storage_user_objects_insert ON storage.objects FOR INSERT
  WITH CHECK (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_user_objects_update ON storage.objects;
CREATE POLICY storage_user_objects_update ON storage.objects FOR UPDATE
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS storage_user_objects_delete ON storage.objects;
CREATE POLICY storage_user_objects_delete ON storage.objects FOR DELETE
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);
-- <<< END 0008_rls_and_storage.sql <<<

-- >>> BEGIN 0009_remove_ai_tables.sql >>>
-- ============================================================================
-- Migration 0009: Remove Exclusively-AI Tables & Functions
-- Preserves all user profiles, tasks, projects, hackathons, goals, habits,
-- health, education, career, finance, notifications, integrations,
-- automation rules/approvals, and activity history with intact RLS.
-- ============================================================================

DROP FUNCTION IF EXISTS public.match_user_embeddings(vector, float, int);

DROP POLICY IF EXISTS ai_messages_own ON public.ai_messages;
DROP POLICY IF EXISTS ai_conversations_select_own ON public.ai_conversations;
DROP POLICY IF EXISTS ai_conversations_insert_own ON public.ai_conversations;
DROP POLICY IF EXISTS ai_conversations_update_own ON public.ai_conversations;
DROP POLICY IF EXISTS ai_conversations_delete_own ON public.ai_conversations;
DROP POLICY IF EXISTS ai_insights_select_own ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_insert_own ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_update_own ON public.ai_insights;
DROP POLICY IF EXISTS ai_insights_delete_own ON public.ai_insights;
DROP POLICY IF EXISTS ai_embeddings_select_own ON public.ai_embeddings;
DROP POLICY IF EXISTS ai_embeddings_insert_own ON public.ai_embeddings;
DROP POLICY IF EXISTS ai_embeddings_update_own ON public.ai_embeddings;
DROP POLICY IF EXISTS ai_embeddings_delete_own ON public.ai_embeddings;

DROP TABLE IF EXISTS public.ai_messages;
DROP TABLE IF EXISTS public.ai_conversations;
DROP TABLE IF EXISTS public.ai_insights;
DROP TABLE IF EXISTS public.ai_embeddings;

-- Rename rule-extracted columns safely if present, keeping user data intact
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'imported_messages' AND column_name = 'ai_summary'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'imported_messages' AND column_name = 'extracted_summary'
  ) THEN
    ALTER TABLE public.imported_messages RENAME COLUMN ai_summary TO extracted_summary;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_preferences' AND column_name = 'ai_auto_extract'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_preferences' AND column_name = 'rule_auto_extract'
  ) THEN
    ALTER TABLE public.user_preferences RENAME COLUMN ai_auto_extract TO rule_auto_extract;
  END IF;
END $$;
-- <<< END 0009_remove_ai_tables.sql <<<
