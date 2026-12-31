import React from 'react';
import { isSupabaseConfigured, SupabaseUserRepository } from '@mytrack/api';
import { AppShell } from '@/components/AppShell';
import { getRepoForUser, requireUserOrRedirect } from '@/lib/server-context';

export default async function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const auth = await requireUserOrRedirect();
  const repo = await getRepoForUser(auth.accessToken);

  let schemaWarning: string | null = null;
  if (repo instanceof SupabaseUserRepository) {
    const schema = await repo.checkSchemaReady();
    if (!schema.ready) {
      schemaWarning =
        'Supabase connected, but database tables have not been created yet. Run supabase/ALL_MIGRATIONS_COMBINED.sql in your Supabase SQL Editor.';
    } else {
      await repo.ensureBootstrap(auth.userId, auth.email).catch(() => {});
    }
  }

  const profile = schemaWarning ? null : await repo.getProfile(auth.userId);
  const inbox = schemaWarning ? { approvals: [] } : await repo.listInbox(auth.userId);
  const pendingCount = inbox.approvals.filter((a) => a.status === 'pending').length;

  return (
    <AppShell
      userEmail={profile?.email || auth.email}
      userName={profile?.full_name || auth.email.split('@')[0] || 'Workspace User'}
      timezone={profile?.timezone || 'Asia/Kolkata'}
      pendingInboxCount={pendingCount}
      persistenceMode={isSupabaseConfigured() ? 'supabase' : 'local'}
    >
      {schemaWarning && (
        <div className="mb-4 rounded-md border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-[13px] text-[#92400e]">
          <span className="font-semibold">Supabase Schema Setup Needed:</span> {schemaWarning}
        </div>
      )}
      {children}
    </AppShell>
  );
}
