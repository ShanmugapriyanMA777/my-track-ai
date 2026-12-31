import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ routines: await auth.repo.listRoutines(auth.userId) });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json();
  if (!body?.title || typeof body.title !== 'string') {
    return NextResponse.json({ error: 'Routine title is required' }, { status: 400 });
  }
  const routine = await auth.repo.createRoutine(auth.userId, body);
  return NextResponse.json({ routine }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  return NextResponse.json({ ok: await auth.repo.deleteRoutine(auth.userId, id) });
}
