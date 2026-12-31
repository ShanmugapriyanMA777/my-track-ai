import { NextRequest, NextResponse } from 'next/server';
import { SupabaseUserRepository } from '@mytrack/api';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  if (auth.repo instanceof SupabaseUserRepository) {
    const schema = await auth.repo.checkSchemaReady();
    if (!schema.ready) {
      return NextResponse.json(
        {
          error:
            'Supabase tables are not initialized yet. Run supabase/ALL_MIGRATIONS_COMBINED.sql in your Supabase SQL Editor.',
          code: 'SCHEMA_NOT_READY',
        },
        { status: 503 }
      );
    }
    await auth.repo.ensureBootstrap(auth.userId, auth.email).catch(() => {});
  }

  const snapshot = await auth.repo.getDashboardSnapshot(auth.userId);
  return NextResponse.json(snapshot);
}
