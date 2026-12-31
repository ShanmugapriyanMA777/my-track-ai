import { NextRequest, NextResponse } from 'next/server';
import { getIntegrationConfigStatus } from '@mytrack/api';
import type { IntegrationProvider } from '@mytrack/types';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const data = await auth.repo.listIntegrations(auth.userId);
  const configStatus = getIntegrationConfigStatus();
  return NextResponse.json({ ...data, configStatus });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json();

  if (body.action === 'disconnect' && body.provider) {
    const ok = await auth.repo.disconnectIntegration(auth.userId, body.provider as IntegrationProvider);
    return NextResponse.json({ ok });
  }

  if (body.action === 'toggle_rule' && body.ruleId) {
    const ok = await auth.repo.toggleAutomationRule(auth.userId, body.ruleId, Boolean(body.enabled));
    return NextResponse.json({ ok });
  }

  if (body.action === 'sync_now' && body.provider) {
    const provider = body.provider as IntegrationProvider;
    if (provider === 'gmail') {
      try {
        const result = await auth.repo.syncGmailNotifications(auth.userId);
        return NextResponse.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gmail synchronization failed.';
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }
    const integrations = await auth.repo.listIntegrations(auth.userId);
    const conn = integrations.connections.find((c) => c.provider === provider);
    if (!conn || conn.status !== 'connected') {
      const msg =
        provider === 'unstop'
          ? 'Unstop sync runs via Gmail alerts, user-exported files, or shared links in Communication Inbox (no public OAuth API configured).'
          : `${provider} is not connected with verified OAuth credentials. Configure environment keys and authorize access first.`;
      await auth.repo.recordIntegrationError(auth.userId, provider, msg, 'not_connected');
      return NextResponse.json({ error: msg, status: 'not_connected' }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: 'Incremental sync dispatched.' });
  }

  return NextResponse.json({ error: 'Unsupported integration action' }, { status: 400 });
}
