import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(await auth.repo.getCareerOverview(auth.userId));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const application = await auth.repo.createJobApplication(auth.userId, body);
    return NextResponse.json({ application }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid application input' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json();
  if (!body?.id || !body?.status) return NextResponse.json({ error: 'id and status required' }, { status: 400 });
  const ok = await auth.repo.updateJobApplicationStatus(auth.userId, body.id, body.status);
  return NextResponse.json({ ok });
}
