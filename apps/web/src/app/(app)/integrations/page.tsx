'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInUserTimezone } from '@mytrack/business-logic';
import { CONNECTION_STATUS_LABELS } from '@mytrack/ui';
import type { AutomationRule, IntegrationConnection, IntegrationProvider, IntegrationSyncLog } from '@mytrack/types';

interface IntegrationsPayload {
  connections: IntegrationConnection[];
  syncLogs: IntegrationSyncLog[];
  rules: AutomationRule[];
  configStatus: {
    googleOAuthConfigured: boolean;
    githubOAuthConfigured: boolean;
    whatsappBusinessConfigured: boolean;
    supabaseConfigured: boolean;
  };
}

const PROVIDER_META: Record<
  IntegrationProvider,
  { title: string; summary: string; scopesNote: string; connectHref?: string }
> = {
  gmail: {
    title: 'Gmail',
    summary: 'Read-only OAuth 2.0 + incremental history sync, plus Android Gmail notification capture and inbox import for hackathons, education, career, and projects.',
    scopesNote: 'Scope: gmail.readonly (never sends, deletes, or modifies emails) · Android: com.google.android.gm',
    connectHref: '/api/integrations/google/connect?service=gmail',
  },
  unstop: {
    title: 'Unstop',
    summary: 'Tracks hackathons, competitions, internships, and job updates via Gmail alerts, authorized exports, or manual capture.',
    scopesNote: 'No password scraping; preserves exact record source (gmail_extraction / imported_file / manual_entry)',
  },
  whatsapp: {
    title: 'WhatsApp',
    summary: 'Supports Android NotificationListenerService, Share-to-App target, and optional Meta WhatsApp Business Cloud API.',
    scopesNote: 'Never bypasses E2E encryption or reads private personal chat databases',
  },
  google_calendar: {
    title: 'Google Calendar',
    summary: 'Synchronizes authorized calendar events and flags scheduling conflicts before saving extracted deadlines.',
    scopesNote: 'Scope: calendar.readonly',
    connectHref: '/api/integrations/google/connect?service=google_calendar',
  },
  github: {
    title: 'GitHub',
    summary: 'OAuth + HMAC-SHA256 verified webhooks for repository activity and project updates.',
    scopesNote: 'Scope: read:user repo',
    connectHref: '/api/integrations/github/connect',
  },
};

export default function IntegrationsPage() {
  const [data, setData] = useState<IntegrationsPayload | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  async function load() {
    const res = await fetch('/api/integrations');
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    load();
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('error')) {
      setBanner(`Integration notice: ${sp.get('error')?.replace(/_/g, ' ')}. Configure OAuth credentials in .env.local to enable live authorization.`);
    } else if (sp.get('connected')) {
      setBanner(`Authorized ${sp.get('connected')} successfully.`);
    }
  }, []);

  async function triggerSync(provider: IntegrationProvider) {
    setBanner(null);
    const res = await fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sync_now', provider }),
    });
    const json = await res.json();
    setBanner(json.error || json.message || 'Sync checked.');
    await load();
  }

  async function disconnect(provider: IntegrationProvider) {
    await fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disconnect', provider }),
    });
    await load();
  }

  async function toggleRule(ruleId: string, enabled: boolean) {
    await fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_rule', ruleId, enabled }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Integrations Center</h1>
          <p className="text-[14px] text-[#5f6368]">
            Connect external accounts using OAuth 2.0 and supported OS mechanisms. Unconfigured providers remain honestly disconnected.
          </p>
        </div>
        <Link href="/inbox" className="mt-btn primary">
          Open Communication Inbox
        </Link>
      </div>

      {banner && (
        <div className="rounded-md border border-[#fde68a] bg-[#fffbeb] px-4 py-2.5 text-[13px] text-[#92400e]">
          {banner}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(data?.connections || []).map((conn) => {
          const meta = PROVIDER_META[conn.provider];
          const isConfigured =
            conn.provider === 'gmail' || conn.provider === 'google_calendar'
              ? data?.configStatus.googleOAuthConfigured
              : conn.provider === 'github'
                ? data?.configStatus.githubOAuthConfigured
                : conn.provider === 'whatsapp'
                  ? data?.configStatus.whatsappBusinessConfigured
                  : true;

          return (
            <section key={conn.id} className="mt-panel flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-semibold">{meta.title}</h2>
                    <div className="text-[12px] text-[#5f6368]">{conn.account_email || conn.account_name || 'No external account authorized'}</div>
                  </div>
                  <span
                    className={`mt-pill ${
                      conn.status === 'connected'
                        ? 'pos'
                        : conn.status === 'failed'
                          ? 'neg'
                          : !isConfigured
                            ? 'warn'
                            : ''
                    }`}
                  >
                    {conn.status === 'not_connected' && !isConfigured
                      ? 'Awaiting OAuth Config'
                      : CONNECTION_STATUS_LABELS[conn.status] || conn.status}
                  </span>
                </div>
                <p className="text-[13px] text-[#5f6368]">{meta.summary}</p>
                <div className="text-[12px] text-[#6b6b6b]">{meta.scopesNote}</div>
                {conn.last_error && (
                  <div className="rounded border border-[#f5c2c7] bg-[#ffedea] px-2.5 py-1.5 text-[12px] text-[#831c1e]">
                    {conn.last_error}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="text-[#6b6b6b] num">
                  Last sync: {conn.last_synced_at ? formatInUserTimezone(conn.last_synced_at) : 'Never'}
                </span>
                <div className="flex items-center gap-2">
                  {meta.connectHref && conn.status !== 'connected' && (
                    <a href={meta.connectHref} className="mt-btn h-8 text-[12px]">
                      Connect OAuth
                    </a>
                  )}
                  {(conn.provider === 'gmail' || conn.provider === 'unstop' || conn.provider === 'whatsapp') && (
                    <Link href="/inbox" className="mt-btn h-8 text-[12px]">
                      Import / Share
                    </Link>
                  )}
                  <button type="button" onClick={() => triggerSync(conn.provider)} className="mt-btn h-8 text-[12px]">
                    Sync Now
                  </button>
                  {conn.status === 'connected' && (
                    <button type="button" onClick={() => disconnect(conn.provider)} className="mt-btn h-8 text-[12px] text-[#c4242a]">
                      Disconnect
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}

        {/* Sixth balanced slot: Supported Local Import & Mobile Companion */}
        <section className="mt-panel flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-semibold">Mobile Share & Authorized Exports</h2>
                <div className="text-[12px] text-[#5f6368]">Local pipeline · Active</div>
              </div>
              <span className="mt-pill pos">Ready</span>
            </div>
            <p className="text-[13px] text-[#5f6368]">
              Import .eml emails, Unstop JSON/CSV exports, or share Android WhatsApp announcements directly into the Communication Inbox.
            </p>
            <div className="text-[12px] text-[#6b6b6b]">
              Runs SHA-256 deduplication, date conflict detection, and approval triage before saving.
            </div>
          </div>
          <div className="pt-3 border-t border-[#f0f0f0] flex items-center justify-between gap-2 text-[12px]">
            <span className="text-[#6b6b6b]">Zero external credentials required</span>
            <Link href="/inbox" className="mt-btn h-8 text-[12px]">
              Import or Share
            </Link>
          </div>
        </section>
      </div>

      {/* Automation Rules & Sync History */}
      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-3">
          <h2 className="text-[16px] font-semibold">Automation rules (approval-gated)</h2>
          <ul className="divide-y divide-[#f0f0f0]">
            {(data?.rules || []).map((rule) => (
              <li key={rule.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[14px] font-medium">{rule.name}</div>
                  <div className="text-[12px] text-[#5f6368]">{rule.description}</div>
                </div>
                <input
                  type="checkbox"
                  checked={rule.is_enabled}
                  onChange={(e) => toggleRule(rule.id, e.target.checked)}
                  aria-label={`Enable ${rule.name}`}
                  className="h-4 w-4 accent-[#141414]"
                />
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:col-span-6 mt-panel space-y-3">
          <h2 className="text-[16px] font-semibold">Synchronization history</h2>
          {(data?.syncLogs || []).length === 0 ? (
            <p className="text-[13px] text-[#5f6368]">No synchronization events recorded yet.</p>
          ) : (
            <table className="mt-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Status</th>
                  <th>Details</th>
                  <th className="num">Time</th>
                </tr>
              </thead>
              <tbody>
                {(data?.syncLogs || []).slice(0, 8).map((log) => (
                  <tr key={log.id}>
                    <td className="capitalize">{log.provider}</td>
                    <td>
                      <span className={`mt-pill ${log.status === 'failed' ? 'neg' : 'pos'}`}>{log.status}</span>
                    </td>
                    <td className="text-[12px] text-[#5f6368]">{log.error_message || `${log.items_created} created`}</td>
                    <td className="num text-[12px] text-[#6b6b6b]">{formatInUserTimezone(log.started_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
