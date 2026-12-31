import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@mytrack/api';
import { requireApiAuth } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { parseBoundedJson } from '@/lib/security';
import { clearLocalSessionCookie, getSupabaseServerClient } from '@/lib/server-context';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const [profile, preferences] = await Promise.all([
    auth.repo.getProfile(auth.userId),
    auth.repo.getPreferences(auth.userId),
  ]);
  return NextResponse.json({ profile, preferences });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const bodyRes = await parseBoundedJson(req, 65_536);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    const body = bodyRes.data as { profile?: Record<string, unknown>; preferences?: Record<string, unknown> };

    const profile = body.profile
      ? await auth.repo.updateProfile(auth.userId, body.profile)
      : await auth.repo.getProfile(auth.userId);
    const preferences = body.preferences
      ? await auth.repo.updatePreferences(auth.userId, body.preferences)
      : await auth.repo.getPreferences(auth.userId);
    return NextResponse.json({ profile, preferences });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit(`delete_acct:${auth.userId}`, 3, 60 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many account deletion requests.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const deleted = await auth.repo.deleteUserAccount(auth.userId);
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    await supabase.auth.signOut().catch(() => {});
  }
  await clearLocalSessionCookie();
  return NextResponse.json({ ok: deleted });
}
