import type { IntegrationConnection } from '@mytrack/types';
import { decryptSecret } from './crypto';

export interface GmailPayloadHeader {
  name?: string;
  value?: string;
}

export interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  headers?: GmailPayloadHeader[];
  parts?: GmailPayloadPart[];
}

export interface GmailApiMessage {
  id: string;
  threadId?: string;
  historyId?: string;
  internalDate?: string;
  snippet?: string;
  labelIds?: string[];
  payload?: GmailPayloadPart;
}

export interface ParsedGmailMessage {
  externalId: string;
  senderName: string;
  senderHandle: string | null;
  subject: string;
  bodyText: string;
  receivedAt: string;
  sourceUrl: string;
  historyId: string | null;
}

export interface GmailSyncResult {
  ok: boolean;
  itemsFetched: number;
  itemsCreated: number;
  duplicatesSkipped: number;
  conflictsFlagged: number;
  nextHistoryId: string | null;
  message: string;
}

export interface GmailTrackingConfig {
  trackedSenders: string[];
  trackAllRecent: boolean;
}

export interface StoredIntegrationSecretRow {
  id: string;
  status: IntegrationConnection['status'];
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  config?: unknown;
}

export interface GmailSyncStorageAdapter {
  getGmailConnection: () => Promise<StoredIntegrationSecretRow | null>;
  getHistoryCursor: (connectionId: string) => Promise<string | null>;
  updateAccessToken: (connectionId: string, accessToken: string, expiresAt: string | null) => Promise<void>;
  markPermissionExpired: (message: string) => Promise<void>;
  recordSyncFailure: (message: string) => Promise<void>;
  ingestMessage: (input: {
    provider: 'gmail';
    external_id: string;
    sender_name: string;
    sender_handle: string | null;
    subject: string;
    body_text: string;
    received_at: string;
    source_url: string;
  }) => Promise<{ duplicate: boolean; conflictDetected: boolean }>;
  finalizeSyncSuccess: (params: {
    connectionId: string;
    nextHistoryId: string | null;
    itemsFetched: number;
    itemsCreated: number;
    duplicatesSkipped: number;
    conflictsFlagged: number;
    startedAt: string;
  }) => Promise<void>;
}

const RELEVANCE_REGEX =
  /\b(unstop|hackathon\w*|devpost|devfolio|mlh|kaggle|hackerearth|codechef|codeforces|competition\w*|challenge\w*|shortlist\w*|finalist|selected|winner|submit\w*|submission\w*|round\s*\d|register\w*|registrat\w*|intern\b|interns\b|internship\w*|interview\w*|job\b|jobs\b|assessment\w*|coding test|offer\s*(?:letter)?|recruit\w*|hiring|career\w*|application|exam\b|exams\b|examination\w*|midterm|semester|assignment\w*|syllabus|university|universities|college\w*|course\b|courses\b|coursework|certificate\w*|certification\w*|github|pull request|milestone\w*|deploy\w*|project\b|projects\b|deadline\w*|due\s+(?:date|by|on)|schedule\w*|meeting|calendar|confirmation\w*|confirmed\b|invitation\w*|invited\b|reminder\w*|workshop|webinar|event\b)\b/i;

const NOISE_SENDER_REGEX = /\b(unsubscribe|promotional|newsletter|digest|marketing|sale|discount|offers|deal of the day|clearance)\b/i;

export function parseGmailTrackingConfig(rawConfig: unknown): GmailTrackingConfig {
  let obj: Record<string, unknown> = {};
  if (typeof rawConfig === 'string') {
    try {
      obj = JSON.parse(rawConfig) as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (rawConfig && typeof rawConfig === 'object') {
    obj = rawConfig as Record<string, unknown>;
  }

  const senders = Array.isArray(obj.tracked_senders)
    ? obj.tracked_senders
        .map((s) => String(s).trim().toLowerCase())
        .filter((s) => s.length >= 3 && s.length <= 140)
        .slice(0, 30)
    : [];

  return {
    trackedSenders: [...new Set(senders)],
    trackAllRecent: Boolean(obj.track_all_recent),
  };
}

function compareHistoryIds(a: string, b: string): number {
  try {
    const ba = BigInt(a);
    const bb = BigInt(b);
    return ba > bb ? 1 : ba < bb ? -1 : 0;
  } catch {
    return a.localeCompare(b);
  }
}

function decodeBase64Url(encoded: string): string {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(normalized, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

function stripBasicHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function decodeGmailBody(payload?: GmailPayloadPart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  if (payload.parts && payload.parts.length > 0) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        const plain = decodeBase64Url(part.body.data).trim();
        if (plain) return plain;
      }
    }
    for (const part of payload.parts) {
      const nested = decodeGmailBody(part);
      if (nested) return nested;
    }
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripBasicHtml(decodeBase64Url(payload.body.data));
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).trim();
  }
  return '';
}

export function parseGmailHeaderAddress(rawFrom: string): { senderName: string; senderHandle: string | null } {
  const clean = rawFrom.trim();
  const angleMatch = clean.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);
  if (angleMatch && angleMatch[2]) {
    const rawName = (angleMatch[1] ?? '').replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].toLowerCase();
    const name = rawName || email;
    return { senderName: name.slice(0, 140), senderHandle: email.slice(0, 140) };
  }
  const emailOnly = clean.match(/^([^\s<>]+@[^\s<>]+)$/);
  if (emailOnly && emailOnly[1]) {
    const email = emailOnly[1];
    return { senderName: email.slice(0, 140), senderHandle: email.toLowerCase().slice(0, 140) };
  }
  return { senderName: (clean || 'Gmail Sender').slice(0, 140), senderHandle: null };
}

export function parseGmailMessagePayload(msg: GmailApiMessage): ParsedGmailMessage {
  const headers = msg.payload?.headers || [];
  const headerMap = new Map<string, string>();
  for (const h of headers) {
    if (h.name && h.value) headerMap.set(h.name.toLowerCase(), h.value);
  }

  const fromRaw = headerMap.get('from') || 'Gmail';
  const { senderName, senderHandle } = parseGmailHeaderAddress(fromRaw);
  const subject = (headerMap.get('subject') || 'Gmail notification').trim().slice(0, 260);
  const body = decodeGmailBody(msg.payload) || msg.snippet || subject;
  const dateHeader = headerMap.get('date');
  let receivedAt = new Date().toISOString();
  if (msg.internalDate && /^\d+$/.test(msg.internalDate)) {
    receivedAt = new Date(Number(msg.internalDate)).toISOString();
  } else if (dateHeader) {
    const parsed = Date.parse(dateHeader);
    if (!Number.isNaN(parsed)) receivedAt = new Date(parsed).toISOString();
  }

  return {
    externalId: `gmail:${msg.id}`,
    senderName,
    senderHandle,
    subject,
    bodyText: body.slice(0, 18000),
    receivedAt,
    sourceUrl: `https://mail.google.com/mail/u/0/#inbox/${encodeURIComponent(msg.id)}`,
    historyId: msg.historyId ?? null,
  };
}

export function isRelevantGmailNotification(input: {
  senderName: string;
  senderHandle: string | null;
  subject: string;
  bodyText: string;
  labelIds?: string[];
  trackedSenders?: string[];
  trackAllRecent?: boolean;
}): boolean {
  if (input.labelIds?.includes('SPAM') || input.labelIds?.includes('TRASH')) {
    return false;
  }

  const handleLower = (input.senderHandle || '').toLowerCase();
  const senderLower = input.senderName.toLowerCase();
  if (input.trackedSenders && input.trackedSenders.length > 0) {
    const matchedWatched = input.trackedSenders.some((entry) => {
      const needle = entry.trim().toLowerCase();
      if (!needle) return false;
      return (handleLower && handleLower.includes(needle)) || senderLower.includes(needle);
    });
    if (matchedWatched) return true;
  }

  const combined = `${input.senderName}\n${input.senderHandle || ''}\n${input.subject}\n${input.bodyText.slice(0, 1500)}`;
  if (RELEVANCE_REGEX.test(combined)) return true;

  if (input.trackAllRecent && !(input.labelIds?.includes('CATEGORY_PROMOTIONS') && NOISE_SENDER_REGEX.test(combined))) {
    return true;
  }
  return false;
}

export async function refreshGoogleOAuthToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; expiresAt: string | null }> {
  const fetchFn = params.fetchImpl ?? fetch;
  const resp = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: params.refreshToken,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      grant_type: 'refresh_token',
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const revoked = resp.status === 400 && /invalid_grant|revoked/i.test(errText);
    const err = new Error(
      revoked
        ? 'Google OAuth refresh token was revoked or expired. Reconnect Gmail OAuth.'
        : `Google token refresh failed (${resp.status}).`
    );
    (err as Error & { permissionExpired?: boolean }).permissionExpired = revoked || resp.status === 401;
    throw err;
  }

  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google token refresh returned no access_token.');
  }

  return {
    accessToken: data.access_token,
    expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null,
  };
}

export async function fetchGmailMessagesIncremental(params: {
  accessToken: string;
  historyCursor: string | null;
  maxMessages?: number;
  rescan?: boolean;
  trackedSenders?: string[];
  trackAllRecent?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  relevantItems: ParsedGmailMessage[];
  fetchedCount: number;
  nextHistoryId: string | null;
}> {
  const fetchFn = params.fetchImpl ?? fetch;
  const headers = { Authorization: `Bearer ${params.accessToken}` };
  const maxMessages = params.maxMessages ?? 30;

  let nextHistoryId: string | null = params.historyCursor;
  const messageIds = new Set<string>();
  let usedHistory = false;

  if (params.historyCursor && !params.rescan) {
    const histUrl = `https://gmail.googleapis.com/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(params.historyCursor)}&historyTypes=messageAdded&maxResults=50`;
    const histResp = await fetchFn(histUrl, { headers });
    if (histResp.status === 401) {
      const err = new Error('Gmail API access token unauthorized (401).');
      (err as Error & { status?: number }).status = 401;
      throw err;
    }
    if (histResp.ok) {
      usedHistory = true;
      const histJson = (await histResp.json()) as {
        historyId?: string;
        history?: Array<{ messagesAdded?: Array<{ message?: { id?: string } }> }>;
      };
      if (histJson.historyId) nextHistoryId = histJson.historyId;
      for (const h of histJson.history || []) {
        for (const added of h.messagesAdded || []) {
          if (added.message?.id) messageIds.add(added.message.id);
        }
      }
    }
  }

  if (!usedHistory) {
    // Broad 30-day scan across Inbox & Updates without fragile search token exclusions;
    // isRelevantGmailNotification applies deterministic filtering and watched-sender matching cleanly.
    const query = '-in:chats -in:spam -in:trash newer_than:30d';
    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxMessages}&q=${encodeURIComponent(query)}`;
    const listResp = await fetchFn(listUrl, { headers });
    if (!listResp.ok) {
      const err = new Error(`Gmail messages.list failed (${listResp.status}).`);
      (err as Error & { status?: number }).status = listResp.status;
      throw err;
    }
    const listJson = (await listResp.json()) as { messages?: Array<{ id: string }> };
    for (const m of (listJson.messages || []).slice(0, maxMessages)) {
      if (m.id) messageIds.add(m.id);
    }

    const profileResp = await fetchFn('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers });
    if (profileResp.ok) {
      const pJson = (await profileResp.json()) as { historyId?: string };
      if (pJson.historyId) nextHistoryId = pJson.historyId;
    }
  }

  const ids = [...messageIds].slice(0, maxMessages);
  const relevantItems: ParsedGmailMessage[] = [];
  let fetchedCount = 0;

  for (const id of ids) {
    const msgResp = await fetchFn(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`,
      { headers }
    );
    if (!msgResp.ok) continue;
    fetchedCount += 1;
    const rawMsg = (await msgResp.json()) as GmailApiMessage;
    const parsed = parseGmailMessagePayload(rawMsg);
    if (rawMsg.historyId && (!nextHistoryId || compareHistoryIds(rawMsg.historyId, nextHistoryId) > 0)) {
      nextHistoryId = rawMsg.historyId;
    }
    if (
      isRelevantGmailNotification({
        senderName: parsed.senderName,
        senderHandle: parsed.senderHandle,
        subject: parsed.subject,
        bodyText: parsed.bodyText,
        labelIds: rawMsg.labelIds,
        trackedSenders: params.trackedSenders,
        trackAllRecent: params.trackAllRecent,
      })
    ) {
      relevantItems.push(parsed);
    }
  }

  return { relevantItems, fetchedCount, nextHistoryId };
}

export async function executeGmailSyncWithAdapter(
  adapter: GmailSyncStorageAdapter,
  options?: { fetchImpl?: typeof fetch; maxMessages?: number; rescan?: boolean }
): Promise<GmailSyncResult> {
  const startedAt = new Date().toISOString();
  const conn = await adapter.getGmailConnection();
  if (!conn || conn.status !== 'connected' || !conn.encrypted_access_token) {
    const msg = 'gmail is not connected with verified OAuth credentials. Connect Gmail OAuth first.';
    await adapter.recordSyncFailure(msg);
    throw new Error(msg);
  }

  const trackingCfg = parseGmailTrackingConfig(conn.config);

  let accessToken = decryptSecret(conn.encrypted_access_token);
  if (!accessToken) {
    const msg = 'Stored Gmail OAuth token could not be decrypted. Reconnect Gmail OAuth.';
    await adapter.markPermissionExpired(msg);
    throw new Error(msg);
  }

  const isNearExpiry =
    conn.token_expires_at && !Number.isNaN(Date.parse(conn.token_expires_at))
      ? Date.parse(conn.token_expires_at) <= Date.now() + 60_000
      : false;

  const tryRefresh = async (): Promise<string> => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const refreshToken = conn.encrypted_refresh_token ? decryptSecret(conn.encrypted_refresh_token) : null;
    if (!clientId || !clientSecret || !refreshToken) {
      const msg = 'Gmail OAuth access expired and no valid refresh token exists. Reconnect Gmail OAuth.';
      await adapter.markPermissionExpired(msg);
      throw new Error(msg);
    }
    try {
      const refreshed = await refreshGoogleOAuthToken({
        refreshToken,
        clientId,
        clientSecret,
        fetchImpl: options?.fetchImpl,
      });
      await adapter.updateAccessToken(conn.id, refreshed.accessToken, refreshed.expiresAt);
      return refreshed.accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google token refresh failed.';
      if ((err as { permissionExpired?: boolean }).permissionExpired) {
        await adapter.markPermissionExpired(msg);
      } else {
        await adapter.recordSyncFailure(msg);
      }
      throw new Error(msg);
    }
  };

  if (isNearExpiry) {
    accessToken = await tryRefresh();
  }

  const cursor = await adapter.getHistoryCursor(conn.id);
  let synced;
  try {
    synced = await fetchGmailMessagesIncremental({
      accessToken,
      historyCursor: cursor,
      maxMessages: options?.maxMessages ?? 30,
      rescan: options?.rescan,
      trackedSenders: trackingCfg.trackedSenders,
      trackAllRecent: trackingCfg.trackAllRecent,
      fetchImpl: options?.fetchImpl,
    });
  } catch (err) {
    if ((err as { status?: number }).status === 401 && conn.encrypted_refresh_token) {
      accessToken = await tryRefresh();
      synced = await fetchGmailMessagesIncremental({
        accessToken,
        historyCursor: cursor,
        maxMessages: options?.maxMessages ?? 30,
        rescan: options?.rescan,
        trackedSenders: trackingCfg.trackedSenders,
        trackAllRecent: trackingCfg.trackAllRecent,
        fetchImpl: options?.fetchImpl,
      });
    } else {
      const msg = err instanceof Error ? err.message : 'Gmail incremental sync failed.';
      await adapter.recordSyncFailure(msg);
      throw new Error(msg);
    }
  }

  let itemsCreated = 0;
  let duplicatesSkipped = 0;
  let conflictsFlagged = 0;

  for (const item of synced.relevantItems) {
    const res = await adapter.ingestMessage({
      provider: 'gmail',
      external_id: item.externalId,
      sender_name: item.senderName,
      sender_handle: item.senderHandle,
      subject: item.subject,
      body_text: item.bodyText,
      received_at: item.receivedAt,
      source_url: item.sourceUrl,
    });
    if (res.duplicate) duplicatesSkipped += 1;
    else itemsCreated += 1;
    if (res.conflictDetected) conflictsFlagged += 1;
  }

  await adapter.finalizeSyncSuccess({
    connectionId: conn.id,
    nextHistoryId: synced.nextHistoryId,
    itemsFetched: synced.fetchedCount,
    itemsCreated,
    duplicatesSkipped,
    conflictsFlagged,
    startedAt,
  });

  return {
    ok: true,
    itemsFetched: synced.fetchedCount,
    itemsCreated,
    duplicatesSkipped,
    conflictsFlagged,
    nextHistoryId: synced.nextHistoryId,
    message:
      itemsCreated > 0
        ? `Synced ${itemsCreated} relevant Gmail message(s) into Communication Inbox for review.`
        : synced.fetchedCount > 0
          ? `Checked ${synced.fetchedCount} Gmail message(s); ${duplicatesSkipped} already tracked.`
          : 'Gmail up to date. No new matching messages in the last sync window.',
  };
}
