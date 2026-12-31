import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`export:${auth.userId}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Export limit exceeded. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const bundle = await auth.repo.exportAllUserData(auth.userId);
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="mytrack-export-${new Date().toISOString().slice(0, 10)}.json"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
