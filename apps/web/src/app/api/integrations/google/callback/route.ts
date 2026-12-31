import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { getRequestOrigin, resolveGoogleRedirectUri } from '@/lib/security';

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const auth = await requireApiAuth(req);
  if (!auth.ok) return NextResponse.redirect(new URL('/auth/login', origin));

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const errParam = req.nextUrl.searchParams.get('error');
  const cookieStore = await cookies();
  const saved = cookieStore.get('mytrack_google_oauth_state')?.value;
  cookieStore.delete('mytrack_google_oauth_state');

  const [savedState, service] = (saved || '').split(':');
  const provider = service === 'google_calendar' ? 'google_calendar' : 'gmail';

  if (errParam || !code || !state || !savedState || state !== savedState) {
    await auth.repo.recordIntegrationError(
      auth.userId,
      provider,
      (errParam || 'OAuth state verification failed.').slice(0, 200),
      'failed'
    );
    return NextResponse.redirect(new URL(`/integrations?error=google_oauth_failed&provider=${provider}`, origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = resolveGoogleRedirectUri(req);

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/integrations?error=missing_google_oauth_env', origin));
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
    return NextResponse.redirect(new URL('/integrations?error=token_exchange_failed', origin));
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

  if (!email && provider === 'gmail') {
    const gmailProfileResp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (gmailProfileResp.ok) {
      const p = (await gmailProfileResp.json()) as { emailAddress?: string };
      email = p.emailAddress ?? null;
    }
  }

  try {
    await auth.repo.saveVerifiedIntegrationTokens(auth.userId, {
      provider,
      accountEmail: email,
      accountName: email,
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token ?? null,
      expiresAt: tokenJson.expires_in ? new Date(Date.now() + tokenJson.expires_in * 1000).toISOString() : null,
      scopes: tokenJson.scope ? tokenJson.scope.split(' ') : [],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save OAuth tokens.';
    return NextResponse.redirect(
      new URL(`/integrations?error=save_token_failed&detail=${encodeURIComponent(msg.slice(0, 140))}`, origin)
    );
  }

  if (provider === 'gmail') {
    try {
      const synced = await auth.repo.syncGmailNotifications(auth.userId, { rescan: true });
      return NextResponse.redirect(
        new URL(
          `/integrations?connected=gmail&synced=${synced.itemsCreated}&checked=${synced.itemsFetched}`,
          origin
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Initial sync failed.';
      return NextResponse.redirect(
        new URL(`/integrations?connected=gmail&sync_error=${encodeURIComponent(msg.slice(0, 140))}`, origin)
      );
    }
  }

  return NextResponse.redirect(new URL(`/integrations?connected=${provider}`, origin));
}
