import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const MONOREPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function getSupabaseConnectOrigins(): string[] {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  try {
    const parsed = new URL(url);
    return [parsed.origin, `wss://${parsed.host}`];
  } catch {
    return [];
  }
}

function buildContentSecurityPolicy(): string {
  const connectSources = ["'self'", ...getSupabaseConnectOrigins()].join(' ');
  const scriptSrc =
    process.env.NODE_ENV === 'production'
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    scriptSrc,
    `connect-src ${connectSources}`,
  ].join('; ');
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: MONOREPO_ROOT,
  transpilePackages: [
    '@mytrack/api',
    '@mytrack/business-logic',
    '@mytrack/types',
    '@mytrack/ui',
    '@mytrack/validation',
  ],
  serverExternalPackages: ['node:sqlite'],
  async headers() {
    const csp = buildContentSecurityPolicy();
    const baseHeaders = [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-DNS-Prefetch-Control', value: 'off' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), geolocation=(), payment=(), usb=(), interest-cohort=(), microphone=(self)',
      },
    ];
    if (process.env.VERCEL || process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://')) {
      baseHeaders.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      });
    }
    return [
      {
        source: '/(.*)',
        headers: baseHeaders,
      },
      {
        source: '/api/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, private' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
        ],
      },
    ];
  },
};

export default nextConfig;
