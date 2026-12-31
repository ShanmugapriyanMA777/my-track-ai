import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import {
  createSupabaseBrowserOrServerClient,
  isSupabaseConfigured,
  LocalSqliteRepository,
  signSessionToken,
  SupabaseUserRepository,
  verifySessionToken,
} from '@mytrack/api';
import { resolve } from 'node:path';

export const SESSION_COOKIE_NAME = 'mytrack_session';

let repoSingleton: LocalSqliteRepository | null = null;

export function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function getLocalRepo(): LocalSqliteRepository {
  if (!repoSingleton) {
    if (isServerlessRuntime() && !process.env.MYTRACK_LOCAL_DB_PATH) {
      throw new Error(
        'Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY) are missing in Vercel Project Settings -> Environment Variables. Add them and redeploy.'
      );
    }
    const dbPath = process.env.MYTRACK_LOCAL_DB_PATH || resolve(process.cwd(), '.local-data', 'mytrack.db');
    repoSingleton = new LocalSqliteRepository(dbPath);
  }
  return repoSingleton;
}

export type ActiveRepository = LocalSqliteRepository | SupabaseUserRepository;

function getSupabaseKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
}

export async function getSupabaseServerClient(accessToken?: string) {
  if (accessToken) {
    return createSupabaseBrowserOrServerClient(accessToken);
  }
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, getSupabaseKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server component read-only context
        }
      },
    },
  });
}

export async function getRepoForUser(accessToken?: string): Promise<ActiveRepository> {
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient(accessToken);
    return new SupabaseUserRepository(supabase);
  }
  return getLocalRepo();
}

export async function getAuthenticatedUser(
  bearerToken?: string
): Promise<{ userId: string; email: string; mode: 'supabase' | 'local'; accessToken?: string } | null> {
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient(bearerToken);
    const { data } = bearerToken ? await supabase.auth.getUser(bearerToken) : await supabase.auth.getUser();
    if (!data.user) return null;
    return {
      userId: data.user.id,
      email: data.user.email || '',
      mode: 'supabase',
      accessToken: bearerToken,
    };
  }

  if (isServerlessRuntime() && !process.env.MYTRACK_LOCAL_DB_PATH) {
    return null;
  }

  if (bearerToken) {
    const payload = verifySessionToken(bearerToken);
    if (payload && getLocalRepo().getProfile(payload.userId)) {
      return { userId: payload.userId, email: payload.email, mode: 'local', accessToken: bearerToken };
    }
  }

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySessionToken(rawToken);
  if (!payload) return null;

  const profile = getLocalRepo().getProfile(payload.userId);
  if (!profile) return null;

  return {
    userId: payload.userId,
    email: payload.email,
    mode: 'local',
  };
}

export async function requireUserOrRedirect() {
  const user = await getAuthenticatedUser();
  if (!user) redirect('/auth/login');
  return user;
}

export function isSecureCookieContext(req?: { nextUrl: { protocol: string }; headers: { get(name: string): string | null } }): boolean {
  if (req) {
    const forwarded = req.headers.get('x-forwarded-proto');
    if (forwarded) return forwarded.split(',')[0]?.trim().toLowerCase() === 'https';
    return req.nextUrl.protocol === 'https:';
  }
  return Boolean(process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://'));
}

export async function setLocalSessionCookie(userId: string, email: string) {
  const token = signSessionToken({ userId, email });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookieContext(),
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearLocalSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}
