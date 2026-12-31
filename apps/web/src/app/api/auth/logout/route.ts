import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@mytrack/api';
import { clearLocalSessionCookie, getSupabaseServerClient } from '@/lib/server-context';
import { verifySameOriginRequest } from '@/lib/security';

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    await supabase.auth.signOut().catch(() => {});
  }
  await clearLocalSessionCookie();
  return NextResponse.json({ ok: true });
}
