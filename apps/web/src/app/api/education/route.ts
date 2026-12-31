import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(await auth.repo.getEducationOverview(auth.userId));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    if (body.kind === 'subject') return NextResponse.json({ subject: await auth.repo.createSubject(auth.userId, body) }, { status: 201 });
    if (body.kind === 'study_session') return NextResponse.json({ session: await auth.repo.createStudySession(auth.userId, body) }, { status: 201 });
    if (body.kind === 'examination') return NextResponse.json({ examination: await auth.repo.createExamination(auth.userId, body) }, { status: 201 });
    if (body.kind === 'certification') return NextResponse.json({ id: await auth.repo.createCertification(auth.userId, body) }, { status: 201 });
    return NextResponse.json({ error: 'Unknown education record kind' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid education input' }, { status: 400 });
  }
}
