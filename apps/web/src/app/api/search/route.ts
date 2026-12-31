import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const q = req.nextUrl.searchParams.get('q') || '';
  const results = await auth.repo.globalSearch(auth.userId, q);
  return NextResponse.json({ results });
}
