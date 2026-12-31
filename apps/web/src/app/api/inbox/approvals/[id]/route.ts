import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { isValidUuid, parseBoundedJson } from '@/lib/security';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid approval identifier' }, { status: 400 });

    const bodyRes = await parseBoundedJson(req, 65_536);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });

    const result = await auth.repo.decideApproval(auth.userId, id, bodyRes.data as Parameters<typeof auth.repo.decideApproval>[2]);
    if (!result) return NextResponse.json({ error: 'Approval item not found' }, { status: 404 });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Approval action failed' }, { status: 400 });
  }
}
