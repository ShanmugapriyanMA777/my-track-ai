-- ============================================================================
-- Optional Development Seed Script (Run manually after creating a test user)
-- Replace :demo_user_id with a real auth.users.id UUID before executing.
-- Production UI never relies on hardcoded seed metrics.
-- ============================================================================

-- Example usage in Supabase SQL Editor:
-- DO $$
-- DECLARE v_user uuid := '00000000-0000-0000-0000-000000000000';
-- BEGIN
--   INSERT INTO public.tasks (user_id, title, priority, status, category, due_at)
--   VALUES (v_user, 'Review hackathon submission checklist', 'high', 'todo', 'Hackathons', timezone('utc', now()) + interval '2 days');
-- END $$;
SELECT 'Seed template ready. Substitute real auth.users UUID before running.' AS info;
