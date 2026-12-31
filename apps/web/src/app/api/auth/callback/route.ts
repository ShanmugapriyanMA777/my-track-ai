import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured, SupabaseUserRepository } from '@mytrack/api';
import { getSupabaseServerClient } from '@/lib/server-context';
import { sanitizeRelativeRedirectPath } from '@/lib/security';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const next = sanitizeRelativeRedirectPath(req.nextUrl.searchParams.get('next'), '/onboarding');

  if (code && isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    const { data } = await supabase.auth.exchangeCodeForSession(code);
    if (data.user) {
      const repo = new SupabaseUserRepository(supabase);
      const schema = await repo.checkSchemaReady();
      if (schema.ready) {
        await repo
          .ensureBootstrap(
            data.user.id,
            data.user.email || '',
            (data.user.user_metadata?.full_name as string | undefined) || undefined
          )
          .catch(() => {});
      }
    }
  }

  return NextResponse.redirect(new URL(next, req.url));
}
