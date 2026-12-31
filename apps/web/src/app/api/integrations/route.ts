import { NextRequest, NextResponse } from 'next/server';
import { getIntegrationConfigStatus } from '@mytrack/api';
import type { IntegrationProvider } from '@mytrack/types';
import { requireApiAuth } from '@/lib/api-auth';
import { parseBoundedJson } from '@/lib/security';

const AUTO_SYNC_INTERVAL_MS = 2 * 60_000;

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

  const bodyRes = await parseBoundedJson<Record<string, unknown>>(req, 65_536);
  if (!bodyRes.ok) {
    return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
  }
  const body = bodyRes.data;

  if (body.action === 'disconnect' && typeof body.provider === 'string') {
    const ok = await auth.repo.disconnectIntegration(auth.userId, body.provider as IntegrationProvider);
    return NextResponse.json({ ok });
  }

  if (body.action === 'toggle_rule' && typeof body.ruleId === 'string') {
    const ok = await auth.repo.toggleAutomationRule(auth.userId, body.ruleId, Boolean(body.enabled));
    return NextResponse.json({ ok });
  }

  if (body.action === 'update_gmail_tracking') {
    const rawSenders = Array.isArray(body.trackedSenders)
      ? body.trackedSenders.map((s) => String(s))
      : typeof body.trackedSenders === 'string'
        ? body.trackedSenders.split(/[\n,;]+/)
        : [];
    const updated = await auth.repo.updateGmailTrackingConfig(auth.userId, {
      trackedSenders: rawSenders,
      trackAllRecent: Boolean(body.trackAllRecent),
    });
    return NextResponse.json({ ok: true, connection: updated });
  }

  if (body.action === 'auto_sync_if_stale') {
    const integrations = await auth.repo.listIntegrations(auth.userId);
    const gmailConn = integrations.connections.find((c) => c.provider === 'gmail');
    if (!gmailConn || gmailConn.status !== 'connected') {
      return NextResponse.json({ synced: false, reason: 'not_connected', connection: gmailConn ?? null });
    }
    const lastMs = gmailConn.last_synced_at ? Date.parse(gmailConn.last_synced_at) : 0;
    const isStale = !lastMs || Number.isNaN(lastMs) || Date.now() - lastMs > AUTO_SYNC_INTERVAL_MS;
    if (!isStale) {
      return NextResponse.json({ synced: false, reason: 'fresh', connection: gmailConn });
    }
    try {
      const result = await auth.repo.syncGmailNotifications(auth.userId, {
        rescan: !gmailConn.last_synced_at,
      });
      return NextResponse.json({ synced: true, result, connection: gmailConn });
    } catch (err) {
      return NextResponse.json({
        synced: false,
        reason: 'error',
        error: err instanceof Error ? err.message : 'Auto-sync failed.',
        connection: gmailConn,
      });
    }
  }

  if (body.action === 'sync_now' && typeof body.provider === 'string') {
    const provider = body.provider as IntegrationProvider;
    if (provider === 'gmail') {
      try {
        const result = await auth.repo.syncGmailNotifications(auth.userId, {
          rescan: Boolean(body.rescan),
        });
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
