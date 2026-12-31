// Supabase Edge Function: Official Meta WhatsApp Business Cloud API Webhook
// Note: Strictly for authorized WhatsApp Business Cloud API accounts — NOT personal WhatsApp scraping.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function verifyMetaSignature(body: string, sigHeader: string | null, appSecret: string): Promise<boolean> {
  if (!sigHeader || !appSecret) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `sha256=${hex}` === sigHeader.trim();
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token && token === Deno.env.get('META_WHATSAPP_VERIFY_TOKEN')) {
      return new Response(challenge || '', { status: 200 });
    }
    return new Response('Forbidden', { status: 403 });
  }

  const rawBody = await req.text();
  const sig = req.headers.get('x-hub-signature-256');
  const appSecret = Deno.env.get('META_APP_SECRET') || '';
  if (!(await verifyMetaSignature(rawBody, sig, appSecret))) {
    return new Response(JSON.stringify({ error: 'Invalid Meta signature' }), { status: 401 });
  }

  const payload = JSON.parse(rawBody);
  const entries = payload?.entry || [];

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  for (const entry of entries) {
    for (const change of entry?.changes || []) {
      const messages = change?.value?.messages || [];
      const phoneNumberId = change?.value?.metadata?.phone_number_id;
      const { data: conn } = await supabase
        .from('integration_connections')
        .select('user_id, id')
        .eq('provider', 'whatsapp')
        .eq('sub_mode', 'business_cloud')
        .eq('external_account_id', phoneNumberId || '')
        .maybeSingle();

      if (!conn) continue;

      for (const msg of messages) {
        const textBody = msg?.text?.body || '';
        if (!textBody) continue;
        await supabase.from('imported_messages').upsert(
          {
            user_id: conn.user_id,
            connection_id: conn.id,
            provider: 'whatsapp_business',
            external_id: msg.id,
            dedup_hash: msg.id,
            sender_name: msg.from || 'WhatsApp Business Contact',
            sender_handle: msg.from || null,
            subject: textBody.slice(0, 120),
            body_preview: textBody.slice(0, 280),
            raw_excerpt: textBody.slice(0, 2000),
            received_at: new Date().toISOString(),
            category: 'personal',
            confidence_score: 0.75,
          },
          { onConflict: 'user_id,provider,external_id', ignoreDuplicates: true }
        );
      }
    }
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
