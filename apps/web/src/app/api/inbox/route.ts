import { NextRequest, NextResponse } from 'next/server';
import type { InboxCategory } from '@mytrack/types';
import { requireApiAuth } from '@/lib/api-auth';
import { parseBoundedJson } from '@/lib/security';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const filter = (req.nextUrl.searchParams.get('filter') || 'all') as InboxCategory | 'all';
  return NextResponse.json(await auth.repo.listInbox(auth.userId, filter));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const bodyRes = await parseBoundedJson<Record<string, unknown>>(req, 2_097_152);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    const body = bodyRes.data;

    // Support batch import (e.g., Unstop JSON/CSV rows or Gmail export array)
    if (Array.isArray(body.items)) {
      let created = 0;
      let duplicates = 0;
      let conflicts = 0;
      for (const item of body.items.slice(0, 50)) {
        const res = await auth.repo.ingestExternalMessage(auth.userId, item as Parameters<typeof auth.repo.ingestExternalMessage>[1]);
        if (res.duplicate) duplicates += 1;
        else created += 1;
        if (res.conflictDetected) conflicts += 1;
      }
      return NextResponse.json({ created, duplicates, conflicts }, { status: 201 });
    }

    const res = await auth.repo.ingestExternalMessage(auth.userId, body as Parameters<typeof auth.repo.ingestExternalMessage>[1]);
    return NextResponse.json(res, { status: res.duplicate ? 200 : 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Message ingestion failed' }, { status: 400 });
  }
}
