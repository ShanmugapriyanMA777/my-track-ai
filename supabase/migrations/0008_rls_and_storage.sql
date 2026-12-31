-- ============================================================================
-- Migration 0008: Row Level Security (RLS), Vector Search RPC & Storage
-- ============================================================================

-- 1. Profiles (id = auth.uid())
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profiles_select_own ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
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
CREATE POLICY hackathon_registrations_own ON public.hackathon_registrations FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY hackathon_members_own ON public.hackathon_members FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_rounds ENABLE ROW LEVEL SECURITY;
CREATE POLICY hackathon_rounds_own ON public.hackathon_rounds FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY hackathon_submissions_own ON public.hackathon_submissions FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.hackathon_achievements ENABLE ROW LEVEL SECURITY;
CREATE POLICY hackathon_achievements_own ON public.hackathon_achievements FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.hackathons h WHERE h.id = hackathon_id AND h.user_id = auth.uid()));

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_members_own ON public.project_members FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_milestones_own ON public.project_milestones FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_tasks_own ON public.project_tasks FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_resources_own ON public.project_resources FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_updates_own ON public.project_updates FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

ALTER TABLE public.routine_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY routine_items_own ON public.routine_items FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.routines r WHERE r.id = routine_id AND r.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.routines r WHERE r.id = routine_id AND r.user_id = auth.uid()));

ALTER TABLE public.habit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY habit_logs_own ON public.habit_logs FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.habits h WHERE h.id = habit_id AND h.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.habits h WHERE h.id = habit_id AND h.user_id = auth.uid()));

ALTER TABLE public.goal_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY goal_progress_own ON public.goal_progress FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = auth.uid()));

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_messages_own ON public.ai_messages FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid()));

ALTER TABLE public.sync_cursors ENABLE ROW LEVEL SECURITY;
CREATE POLICY sync_cursors_own ON public.sync_cursors FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()));

ALTER TABLE public.integration_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_permissions_own ON public.integration_permissions FOR ALL
  USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()))
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.integration_connections ic WHERE ic.id = connection_id AND ic.user_id = auth.uid()));

ALTER TABLE public.extracted_actions ENABLE ROW LEVEL SECURITY;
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

CREATE POLICY storage_user_objects_select ON storage.objects FOR SELECT
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY storage_user_objects_insert ON storage.objects FOR INSERT
  WITH CHECK (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY storage_user_objects_update ON storage.objects FOR UPDATE
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY storage_user_objects_delete ON storage.objects FOR DELETE
  USING (bucket_id IN ('avatars', 'certificates', 'project-resources', 'exports') AND (storage.foldername(name))[1] = auth.uid()::text);
