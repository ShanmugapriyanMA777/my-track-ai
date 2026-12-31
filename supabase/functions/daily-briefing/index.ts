// Supabase Edge Function: Scheduled Daily Briefing & Deadline Reminders (Rule-Based)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('AUTOMATION_CRON_SECRET');
  const provided = req.headers.get('x-cron-secret');
  if (!cronSecret || provided !== cronSecret) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { data: prefs } = await supabase.from('user_preferences').select('user_id, timezone');
  let processed = 0;

  for (const pref of prefs || []) {
    const { count: pendingTasks } = await supabase
      .from('tasks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', pref.user_id)
      .in('status', ['todo', 'in_progress']);

    const { count: overdueTasks } = await supabase
      .from('tasks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', pref.user_id)
      .in('status', ['todo', 'in_progress'])
      .lt('due_at', new Date().toISOString());

    const { count: pendingApprovals } = await supabase
      .from('automation_approvals')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', pref.user_id)
      .eq('status', 'pending');

    await supabase.from('activity_events').insert({
      user_id: pref.user_id,
      module: 'automation',
      event_type: 'daily.briefing',
      title: `Daily check (${pref.timezone}): ${pendingTasks ?? 0} open, ${overdueTasks ?? 0} overdue`,
      description: `${pendingApprovals ?? 0} inbox items awaiting confirmation.`,
    });

    await supabase.from('automation_runs').insert({
      user_id: pref.user_id,
      trigger_source: 'daily_schedule',
      status: 'executed',
      input_summary: `Rule briefing (${pref.timezone})`,
      result_summary: `${pendingTasks ?? 0} open tasks, ${overdueTasks ?? 0} overdue, ${pendingApprovals ?? 0} pending approvals`,
    });

    processed += 1;
  }

  return new Response(JSON.stringify({ ok: true, processed }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
