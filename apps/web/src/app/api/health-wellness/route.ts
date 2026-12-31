import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(await auth.repo.getHealthOverview(auth.userId));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    if (body.action === 'toggle_privacy') {
      const profile = await auth.repo.updateProfile(auth.userId, {
        health_privacy_locked: Boolean(body.locked),
      });
      return NextResponse.json({ profile });
    }
    const created = await auth.repo.createHealthEntry(auth.userId, body);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid health entry' }, { status: 400 });
  }
}
