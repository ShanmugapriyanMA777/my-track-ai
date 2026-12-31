import { NextResponse } from 'next/server';
import { getIntegrationConfigStatus, isSupabaseConfigured, SupabaseUserRepository } from '@mytrack/api';
import { getSupabaseServerClient } from '@/lib/server-context';

export async function GET() {
  const status = getIntegrationConfigStatus();
  let supabaseSchemaReady: boolean | null = null;
  if (isSupabaseConfigured()) {
    try {
      const supabase = await getSupabaseServerClient();
      const repo = new SupabaseUserRepository(supabase);
      supabaseSchemaReady = (await repo.checkSchemaReady()).ready;
    } catch {
      supabaseSchemaReady = false;
    }
  }

  return NextResponse.json({
    ok: true,
    service: 'mytrack-ai-web',
    persistenceMode: status.supabaseConfigured ? 'supabase' : 'local-sqlite',
    supabaseSchemaReady,
    automationMode: 'rule-based',
    integrationsConfigured: {
      googleOAuth: status.googleOAuthConfigured,
      githubOAuth: status.githubOAuthConfigured,
      whatsappBusiness: status.whatsappBusinessConfigured,
    },
    timestampUtc: new Date().toISOString(),
  });
}
