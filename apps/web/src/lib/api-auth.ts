import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, getRepoForUser, type ActiveRepository } from './server-context';
import { checkRateLimit } from './rate-limit';
import { getClientIp, verifySameOriginRequest } from './security';

export async function requireApiAuth(req: NextRequest): Promise<
  | {
      ok: true;
      userId: string;
      email: string;
      mode: 'supabase' | 'local';
      accessToken?: string;
      repo: ActiveRepository;
    }
  | { ok: false; response: NextResponse }
> {
  const sameOrigin = verifySameOriginRequest(req);
  if (!sameOrigin.ok) {
    return {
      ok: false,
      response: NextResponse.json({ error: sameOrigin.reason }, { status: 403 }),
    };
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`api:${ip}`, 180, 60_000);
  if (!rl.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Rate limit exceeded. Please try again shortly.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rl.retryAfterSeconds),
            'X-RateLimit-Remaining': '0',
          },
        }
      ),
    };
  }

  const authHeader = req.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  const user = await getAuthenticatedUser(bearerToken);
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const repo = await getRepoForUser(user.accessToken);
  return { ok: true, ...user, repo };
}
