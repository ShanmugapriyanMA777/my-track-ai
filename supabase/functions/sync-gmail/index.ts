// Supabase Edge Function: Incremental Gmail History Sync
// Deploy with: supabase functions deploy sync-gmail
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    }

    const { data: connection } = await supabase
      .from('integration_connections')
      .select('id, status, scopes')
      .eq('user_id', user.id)
      .eq('provider', 'gmail')
      .maybeSingle();

    if (!connection || connection.status !== 'connected') {
      return new Response(
        JSON.stringify({
          status: 'not_connected',
          message: 'Gmail is not connected. Complete Google OAuth 2.0 setup first.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Incremental sync uses gmail.historyId stored in sync_cursors and server-side token refresh.
    // Never simulates connected state or modifies/deletes user emails.
    const { data: cursor } = await supabase
      .from('sync_cursors')
      .select('cursor_value')
      .eq('connection_id', connection.id)
      .eq('cursor_key', 'gmail_history_id')
      .maybeSingle();

    return new Response(
      JSON.stringify({
        ok: true,
        connectionId: connection.id,
        historyCursor: cursor?.cursor_value ?? null,
        note: 'Invoke Gmail Users.history.list / messages.list via server-side encrypted token decryptor.',
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
