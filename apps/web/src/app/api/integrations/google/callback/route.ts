import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return NextResponse.redirect(new URL('/auth/login', req.url));

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const errParam = req.nextUrl.searchParams.get('error');
  const cookieStore = await cookies();
  const saved = cookieStore.get('mytrack_google_oauth_state')?.value;
  cookieStore.delete('mytrack_google_oauth_state');

  const [savedState, service] = (saved || '').split(':');
  const provider = service === 'google_calendar' ? 'google_calendar' : 'gmail';

  if (errParam || !code || !state || !savedState || state !== savedState) {
    await auth.repo.recordIntegrationError(auth.userId, provider, errParam || 'OAuth state verification failed.', 'failed');
    return NextResponse.redirect(new URL(`/integrations?error=google_oauth_failed&provider=${provider}`, req.url));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${new URL(req.url).origin}/api/integrations/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL(`/integrations?error=missing_google_oauth_env`, req.url));
  }

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenResp.ok) {
    await auth.repo.recordIntegrationError(auth.userId, provider, 'Google token exchange failed.', 'failed');
    return NextResponse.redirect(new URL(`/integrations?error=token_exchange_failed`, req.url));
  }

  const tokenJson = (await tokenResp.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  let email: string | null = null;
  const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (userInfoResp.ok) {
    const info = (await userInfoResp.json()) as { email?: string };
    email = info.email ?? null;
  }

  await auth.repo.saveVerifiedIntegrationTokens(auth.userId, {
    provider,
    accountEmail: email,
    accountName: email,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token ?? null,
    expiresAt: tokenJson.expires_in ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString() : null,
    scopes: tokenJson.scope ? tokenJson.scope.split(' ') : [],
  });

  return NextResponse.redirect(new URL(`/integrations?connected=${provider}`, req.url));
}
