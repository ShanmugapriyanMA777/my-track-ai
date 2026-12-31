// Supabase Edge Function: Signature-Verified GitHub Webhook Receiver
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function verifySignature(body: string, sigHeader: string | null, secret: string): Promise<boolean> {
  if (!sigHeader || !secret) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `sha256=${hex}` === sigHeader.trim();
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('GITHUB_WEBHOOK_SECRET') || '';
  const rawBody = await req.text();
  const sig = req.headers.get('x-hub-signature-256');

  if (!(await verifySignature(rawBody, sig, secret))) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), { status: 401 });
  }

  const event = req.headers.get('x-github-event') || 'push';
  const payload = JSON.parse(rawBody);
  const repoUrl: string | undefined = payload?.repository?.html_url;
  const deliveryId = req.headers.get('x-github-delivery') || crypto.randomUUID();

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  if (repoUrl) {
    const { data: projects } = await supabase
      .from('projects')
      .select('id, user_id, name')
      .eq('github_repo_url', repoUrl);

    for (const proj of projects || []) {
      await supabase.from('automation_approvals').insert({
        user_id: proj.user_id,
        action_type: 'add_project_update',
        title: `GitHub ${event} on ${proj.name}`,
        summary: `Received ${event} event (delivery ${deliveryId}) for ${repoUrl}. Approve to log update on project timeline.`,
        proposed_payload: { project_id: proj.id, event, repo_url: repoUrl, delivery_id: deliveryId },
        confidence_score: 0.98,
        status: 'pending',
      });
    }
  }

  return new Response(JSON.stringify({ ok: true, deliveryId }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
