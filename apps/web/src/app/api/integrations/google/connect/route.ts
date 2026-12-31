import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { getRequestOrigin, resolveGoogleRedirectUri } from '@/lib/security';
import { isSecureCookieContext } from '@/lib/server-context';

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const auth = await requireApiAuth(req);
  if (!auth.ok) return NextResponse.redirect(new URL('/auth/login', origin));

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = resolveGoogleRedirectUri(req);
  const scopeType = req.nextUrl.searchParams.get('service') === 'google_calendar' ? 'google_calendar' : 'gmail';

  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(new URL(`/integrations?error=missing_google_oauth_env&provider=${scopeType}`, origin));
  }

  const state = randomBytes(24).toString('hex');
  const cookieStore = await cookies();
  cookieStore.set('mytrack_google_oauth_state', `${state}:${scopeType}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookieContext(req),
    maxAge: 600,
    path: '/',
  });

  const scopes =
    scopeType === 'google_calendar'
      ? 'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email'
      : 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email';

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });

  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}
