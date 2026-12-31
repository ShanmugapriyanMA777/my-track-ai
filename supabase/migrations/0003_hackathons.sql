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

CREATE TRIGGER trg_hackathon_achievements_updated_at
  BEFORE UPDATE ON public.hackathon_achievements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
