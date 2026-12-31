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
