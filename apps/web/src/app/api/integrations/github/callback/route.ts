import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return NextResponse.redirect(new URL('/auth/login', req.url));

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const cookieStore = await cookies();
  const savedState = cookieStore.get('mytrack_github_oauth_state')?.value;
  cookieStore.delete('mytrack_github_oauth_state');

  if (!code || !state || !savedState || state !== savedState) {
    await auth.repo.recordIntegrationError(auth.userId, 'github', 'GitHub OAuth state verification failed.', 'failed');
    return NextResponse.redirect(new URL('/integrations?error=github_oauth_failed', req.url));
  }

  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/integrations?error=missing_github_oauth_env', req.url));
  }

  const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code }),
  });

  if (!tokenResp.ok) {
    await auth.repo.recordIntegrationError(auth.userId, 'github', 'GitHub token exchange failed.', 'failed');
    return NextResponse.redirect(new URL('/integrations?error=github_token_failed', req.url));
  }

  const tokenJson = (await tokenResp.json()) as { access_token?: string; scope?: string };
  if (!tokenJson.access_token) {
    await auth.repo.recordIntegrationError(auth.userId, 'github', 'Missing access token from GitHub.', 'failed');
    return NextResponse.redirect(new URL('/integrations?error=github_token_failed', req.url));
  }

  const userResp = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}`, 'User-Agent': 'MyTrack-AI' },
  });
  const ghUser = userResp.ok ? ((await userResp.json()) as { login?: string; id?: number }) : {};

  await auth.repo.saveVerifiedIntegrationTokens(auth.userId, {
    provider: 'github',
    accountName: ghUser.login ?? null,
    externalAccountId: ghUser.id ? String(ghUser.id) : null,
    accessToken: tokenJson.access_token,
    scopes: tokenJson.scope ? tokenJson.scope.split(',') : ['read:user'],
  });

  return NextResponse.redirect(new URL('/integrations?connected=github', req.url));
}
