import { NextRequest, NextResponse } from 'next/server';
import { signUpSchema } from '@mytrack/validation';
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
  const rl = checkRateLimit(`signup:ip:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many signup requests.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const bodyRes = await parseBoundedJson(req, 16_384);
    if (!bodyRes.ok) {
      return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    }
    const parsed = signUpSchema.safeParse(bodyRes.data);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 });
    }

    if (isSupabaseConfigured()) {
      const supabase = await getSupabaseServerClient();
      const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
      const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
      const origin =
        process.env.NEXT_PUBLIC_APP_URL ||
        (forwardedHost ? `${forwardedProto || 'https'}://${forwardedHost}` : req.nextUrl.origin);
      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${origin}/api/auth/callback`,
          data: {
            full_name: parsed.data.full_name,
            timezone: parsed.data.timezone,
          },
        },
      });
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });

      if (data.user && data.session) {
        const repo = new SupabaseUserRepository(supabase);
        await repo.ensureBootstrap(data.user.id, data.user.email || parsed.data.email, parsed.data.full_name).catch(() => {});
      }

      return NextResponse.json(
        {
          user: data.user,
          session: data.session,
          token: data.session?.access_token ?? null,
          needsEmailConfirmation: Boolean(data.user && !data.session),
        },
        { status: 201 }
      );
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

    const result = getLocalRepo().signUpLocal(parsed.data);
    await setLocalSessionCookie(result.user.id, result.user.email);
    const token = signSessionToken({ userId: result.user.id, email: result.user.email });
    return NextResponse.json({ user: result.user, profile: result.profile, token, needsEmailConfirmation: false }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Signup failed' }, { status: 400 });
  }
}
