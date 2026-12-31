import type { NextRequest } from 'next/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getRequestOrigin(req: NextRequest): string {
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');
  if (forwardedHost) {
    return `${forwardedProto || req.nextUrl.protocol.replace(':', '') || 'https'}://${forwardedHost}`;
  }
  return process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
}

export function resolveGoogleRedirectUri(req: NextRequest): string {
  const origin = getRequestOrigin(req);
  const configured = process.env.GOOGLE_REDIRECT_URI;
  if (configured && !(process.env.VERCEL && configured.includes('localhost'))) {
    return configured;
  }
  return `${origin}/api/integrations/google/callback`;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  return 'local';
}

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

/**
 * Prevents Open Redirect vulnerabilities on auth callback URLs.
 * Only accepts relative same-origin paths (starting with a single '/').
 */
export function sanitizeRelativeRedirectPath(rawPath: string | null | undefined, fallback = '/onboarding'): string {
  if (!rawPath) return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\') || /[\r\n\0]/.test(trimmed)) {
    return fallback;
  }
  try {
    const testBase = 'https://mytrack.local';
    const resolved = new URL(trimmed, testBase);
    if (resolved.origin !== testBase) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Enforces CSRF / same-origin checks on state-changing HTTP requests.
 * Native Bearer-token clients without browser Origin headers remain supported,
 * while cross-site browser requests or forged Origin/Referer headers are rejected.
 */
export function verifySameOriginRequest(req: NextRequest): { ok: true } | { ok: false; reason: string } {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const fetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite === 'cross-site') {
    return { ok: false, reason: 'Cross-site state-changing request rejected.' };
  }

  const allowedOrigins = new Set<string>([req.nextUrl.origin]);
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.nextUrl.protocol.replace(':', '');
  if (host) {
    allowedOrigins.add(`${proto}://${host}`);
  }
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (configuredAppUrl) {
    try {
      allowedOrigins.add(new URL(configuredAppUrl).origin);
    } catch {
      // ignore invalid env URL
    }
  }

  const originHeader = req.headers.get('origin');
  if (originHeader) {
    try {
      const origin = new URL(originHeader).origin;
      if (!allowedOrigins.has(origin)) {
        return { ok: false, reason: 'Request origin mismatch.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'Malformed Origin header.' };
    }
  }

  const authHeader = req.headers.get('authorization');
  const hasBearer = Boolean(authHeader?.startsWith('Bearer '));
  const refererHeader = req.headers.get('referer');

  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.has(refererOrigin)) {
        return { ok: false, reason: 'Referer origin mismatch.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'Malformed Referer header.' };
    }
  }

  // Browser cookie mutations with missing Origin & missing Referer can come from CSRF triggers
  // unless using explicit Bearer auth or strict same-origin Fetch metadata.
  if (!hasBearer && fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return { ok: false, reason: 'Missing trusted Origin for browser request.' };
  }

  return { ok: true };
}

export async function parseBoundedJson<T = Record<string, unknown>>(
  req: NextRequest,
  maxBytes = 524_288
): Promise<{ ok: true; data: T } | { ok: false; status: 400 | 413; error: string }> {
  const lenHeader = req.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload exceeds allowed size limit.' };
  }
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload exceeds allowed size limit.' };
    }
    if (!raw.trim()) {
      return { ok: false, status: 400, error: 'Empty JSON body.' };
    }
    return { ok: true, data: JSON.parse(raw) as T };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}
