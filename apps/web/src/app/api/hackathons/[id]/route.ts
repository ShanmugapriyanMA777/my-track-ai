import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { isValidUuid, parseBoundedJson } from '@/lib/security';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid hackathon identifier' }, { status: 400 });

  const detail = await auth.repo.getHackathonDetail(auth.userId, id);
  if (!detail) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
  return NextResponse.json(detail);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid hackathon identifier' }, { status: 400 });

    const bodyRes = await parseBoundedJson<Record<string, unknown>>(req, 262_144);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    const body = bodyRes.data;

    if (body.action === 'toggle_checklist' && typeof body.roundId === 'string' && typeof body.itemId === 'string') {
      const round = await auth.repo.toggleHackathonChecklistItem(auth.userId, id, body.roundId, body.itemId);
      if (!round) return NextResponse.json({ error: 'Round not found' }, { status: 404 });
      return NextResponse.json({ round });
    }
    if (body.action === 'add_member' && typeof body.member_name === 'string') {
      const memberId = await auth.repo.addHackathonMember(auth.userId, id, body as { member_name: string; member_email?: string | null; role?: string });
      if (!memberId) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
      return NextResponse.json({ memberId }, { status: 201 });
    }
    if (body.action === 'add_submission' && typeof body.title === 'string') {
      const submissionId = await auth.repo.addHackathonSubmission(auth.userId, id, body as { title: string; repo_url?: string | null; demo_url?: string | null; deck_url?: string | null; notes?: string | null });
      if (!submissionId) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
      return NextResponse.json({ submissionId }, { status: 201 });
    }

    const hackathon = await auth.repo.updateHackathon(auth.userId, id, body);
    if (!hackathon) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
    return NextResponse.json({ hackathon });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid hackathon identifier' }, { status: 400 });

  const ok = await auth.repo.deleteHackathon(auth.userId, id);
  if (!ok) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
