# MyTrack AI — Database Schema Reference

All migrations live in `supabase/migrations/` (`0001` through `0009`).

## Migration 0009 (AI Table Cleanup)
- Drops exclusively-AI tables (`ai_messages`, `ai_conversations`, `ai_insights`, `ai_embeddings`) and `match_user_embeddings` RPC.
- Renames `imported_messages.ai_summary` to `extracted_summary` without losing user message data.
- Preserves all user tables, foreign keys, and Row Level Security (`auth.uid() = user_id`) policies across every module.

## Active Table Inventory (57 Tables)
- **User & Security**: `profiles`, `user_preferences`, `connected_accounts`, `notification_devices`, `audit_logs`, `activity_events`
- **Hackathons**: `hackathons`, `hackathon_registrations`, `hackathon_members`, `hackathon_rounds`, `hackathon_submissions`, `hackathon_achievements`
- **Projects**: `projects`, `project_members`, `project_milestones`, `project_tasks`, `project_resources`, `project_updates`
- **Planner & Habits**: `tasks`, `routines`, `routine_items`, `habits`, `habit_logs`, `time_sessions`, `calendar_events`
- **Health**: `health_logs`, `nutrition_logs`, `water_logs`, `workouts`, `sleep_logs`, `activity_logs`
- **Education**: `subjects`, `study_sessions`, `examinations`, `learning_resources`, `certifications`
- **Career**: `job_applications`, `career_achievements`
- **Finance**: `transactions`, `budgets`, `savings_goals`, `subscriptions`
- **Goals & Automation**: `goals`, `goal_progress`, `reminders`, `automation_rules`, `automation_runs`
- **Integrations & Inbox**: `integration_connections`, `sync_cursors`, `integration_permissions`, `imported_messages`, `extracted_opportunities`, `extracted_deadlines`, `extracted_actions`, `source_links`, `automation_approvals`, `integration_sync_logs`
