import { NextRequest, NextResponse } from 'next/server';
import { signInSchema } from '@mytrack/validation';
import { isSupabaseConfigured, signSessionToken, SupabaseUserRepository } from '@mytrack/api';
import { getLocalRepo, getSupabaseServerClient, isServerlessRuntime, setLocalSessionCookie } from '@/lib/server-context';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp, parseBoundedJson, verifySameOriginRequest } from '@/lib/security';

export async function POST(req: NextRequest) {
  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return NextResponse.json({ error: originCheck.reason }, { status: 403 });
  }

  const ip = getClientIp(req);
  const ipRl = checkRateLimit(`login:ip:${ip}`, 30, 60_000);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: 'Too many login attempts.' },
      { status: 429, headers: { 'Retry-After': String(ipRl.retryAfterSeconds) } }
    );
  }

  try {
    const bodyRes = await parseBoundedJson(req, 16_384);
    if (!bodyRes.ok) {
      return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    }
    const parsed = signInSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email and password required.' }, { status: 400 });
    }

    const emailKey = parsed.data.email.trim().toLowerCase();
    const acctRl = checkRateLimit(`login:acct:${emailKey}`, 10, 5 * 60_000);
    if (!acctRl.allowed) {
      return NextResponse.json(
        { error: 'Too many login attempts for this account. Wait a few minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(acctRl.retryAfterSeconds) } }
      );
    }

    if (isSupabaseConfigured()) {
      const supabase = await getSupabaseServerClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 401 });

      let profile = null;
      if (data.user) {
        const repo = new SupabaseUserRepository(supabase);
        const schema = await repo.checkSchemaReady();
        if (schema.ready) {
          await repo
            .ensureBootstrap(
              data.user.id,
              data.user.email || parsed.data.email,
              (data.user.user_metadata?.full_name as string | undefined) || undefined
            )
            .catch(() => {});
          profile = await repo.getProfile(data.user.id);
        }
      }

      return NextResponse.json({
        user: data.user,
        session: data.session,
        profile,
        token: data.session?.access_token ?? null,
      });
    }

    if (isServerlessRuntime() && !process.env.MYTRACK_LOCAL_DB_PATH) {
      return NextResponse.json(
        {
          error:
            'Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are not configured in Vercel Project Settings -> Environment Variables. Add them and redeploy.',
        },
        { status: 503 }
      );
    }

    const result = getLocalRepo().signInLocal(parsed.data.email, parsed.data.password);
    await setLocalSessionCookie(result.user.id, result.user.email);
    const token = signSessionToken({ userId: result.user.id, email: result.user.email });
    return NextResponse.json({ user: result.user, profile: result.profile, token });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid credentials' }, { status: 401 });
  }
}
