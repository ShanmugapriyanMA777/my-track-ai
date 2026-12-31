import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ hackathons: await auth.repo.listHackathons(auth.userId) });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const hackathon = await auth.repo.createHackathon(auth.userId, body);
    return NextResponse.json({ hackathon }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid hackathon input' }, { status: 400 });
  }
}
