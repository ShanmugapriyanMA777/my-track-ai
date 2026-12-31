import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { parseBoundedJson } from '@/lib/security';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const ics = await auth.repo.exportIcsEvents(auth.userId);
  return new NextResponse(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="mytrack-calendar.ics"',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const bodyRes = await parseBoundedJson<{ icsContent?: string }>(req, 2_097_152);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });

    const body = bodyRes.data;
    if (!body?.icsContent || typeof body.icsContent !== 'string') {
      return NextResponse.json({ error: 'icsContent string is required' }, { status: 400 });
    }
    const result = await auth.repo.importIcsEvents(auth.userId, body.icsContent);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'ICS import failed' }, { status: 400 });
  }
}
