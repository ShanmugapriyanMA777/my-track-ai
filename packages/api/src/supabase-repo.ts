import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getSupabasePublicKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    getSupabasePublicKey() &&
    process.env.NEXT_PUBLIC_SUPABASE_URL.startsWith('http')
  );
}

export function createSupabaseBrowserOrServerClient(accessToken?: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = getSupabasePublicKey();
  if (!url || !anonKey) {
    throw new Error('Supabase URL and Anon/Publishable Key are not configured in environment variables.');
  }
  return createClient(url, anonKey, {
    global: accessToken
      ? {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
      : undefined,
  });
}

export interface IntegrationConfigStatus {
  googleOAuthConfigured: boolean;
  githubOAuthConfigured: boolean;
  whatsappBusinessConfigured: boolean;
  supabaseConfigured: boolean;
}

export function getIntegrationConfigStatus(): IntegrationConfigStatus {
  return {
    googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    githubOAuthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    whatsappBusinessConfigured: Boolean(
      process.env.META_APP_SECRET && process.env.META_WHATSAPP_VERIFY_TOKEN
    ),
    supabaseConfigured: isSupabaseConfigured(),
  };
}
