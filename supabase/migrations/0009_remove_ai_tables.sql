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
