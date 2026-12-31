'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COMMON_TIMEZONES } from '@mytrack/ui';

export default function SettingsPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState('INR');
  const [focusTarget, setFocusTarget] = useState(240);
  const [waterTarget, setWaterTarget] = useState(2500);
  const [healthLocked, setHealthLocked] = useState(true);
  const [requireApproval, setRequireApproval] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.profile) {
          setFullName(data.profile.full_name || '');
          setBio(data.profile.bio || '');
          setTimezone(data.profile.timezone || 'Asia/Kolkata');
          setHealthLocked(Boolean(data.profile.health_privacy_locked));
        }
        if (data?.preferences) {
          setCurrency(data.preferences.currency || 'INR');
          setFocusTarget(data.preferences.daily_focus_target_minutes ?? 240);
          setWaterTarget(data.preferences.daily_water_target_ml ?? 2500);
          setRequireApproval(Boolean(data.preferences.require_approval_for_mutations));
        }
      });
  }, []);

  async function saveAll(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(null);
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        profile: {
          full_name: fullName,
          bio: bio || null,
          timezone,
          health_privacy_locked: healthLocked,
        },
        preferences: {
          timezone,
          currency,
          daily_focus_target_minutes: Number(focusTarget),
          daily_water_target_ml: Number(waterTarget),
          require_approval_for_mutations: requireApproval,
        },
      }),
    });
    if (res.ok) {
      setSavedNotice('Settings saved.');
      router.refresh();
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirm !== 'DELETE') return;
    const res = await fetch('/api/profile', { method: 'DELETE' });
    if (res.ok) {
      router.push('/auth/signup');
      router.refresh();
    }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight">Settings & Privacy</h1>
        <p className="text-[14px] text-[#5f6368]">Manage profile, timezone, privacy controls, data export, and account deletion.</p>
      </div>

      {savedNotice && (
        <div className="rounded-md border border-[#b7e4c7] bg-[#dcfae5] px-4 py-2 text-[13px] text-[#04250e]">
          {savedNotice}
        </div>
      )}

      <form onSubmit={saveAll} className="space-y-8">
        <div className="grid gap-6 md:grid-cols-12 items-start pb-8 border-b border-[#e6e6e6]">
          <div className="md:col-span-4 space-y-1">
            <h2 className="text-[16px] font-semibold">Profile & timezone</h2>
            <p className="text-[13px] text-[#5f6368]">
              Timestamps are stored in UTC and formatted in your chosen timezone ({timezone}).
            </p>
          </div>
          <div className="md:col-span-8 mt-panel space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="s-name" className="text-[13px] font-medium">Full name</label>
              <input id="s-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-input" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="s-bio" className="text-[13px] font-medium">Bio / Academic & Career focus</label>
              <input id="s-bio" value={bio} onChange={(e) => setBio(e.target.value)} className="mt-input" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="s-tz" className="text-[13px] font-medium">Timezone</label>
                <select id="s-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} className="mt-input">
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="s-curr" className="text-[13px] font-medium">Currency</label>
                <select id="s-curr" value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-input">
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="s-focus" className="text-[13px] font-medium">Daily focus target (minutes)</label>
                <input id="s-focus" type="number" value={focusTarget} onChange={(e) => setFocusTarget(Number(e.target.value))} className="mt-input num" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="s-water" className="text-[13px] font-medium">Daily water target (ml)</label>
                <input id="s-water" type="number" value={waterTarget} onChange={(e) => setWaterTarget(Number(e.target.value))} className="mt-input num" />
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-12 items-start pb-8 border-b border-[#e6e6e6]">
          <div className="md:col-span-4 space-y-1">
            <h2 className="text-[16px] font-semibold">Privacy & automation safety</h2>
            <p className="text-[13px] text-[#5f6368]">
              Control health record visibility and require approval before external triggers create records.
            </p>
          </div>
          <div className="md:col-span-8 mt-panel space-y-4">
            <label className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[14px] font-medium">Health privacy lock</div>
                <div className="text-[12px] text-[#5f6368]">Hide personal health logs from Overview summaries.</div>
              </div>
              <input type="checkbox" checked={healthLocked} onChange={(e) => setHealthLocked(e.target.checked)} className="h-4 w-4 accent-[#141414]" />
            </label>
            <label className="flex items-center justify-between gap-4 pt-3 border-t border-[#f0f0f0]">
              <div>
                <div className="text-[14px] font-medium">Require explicit approval for inbox actions</div>
                <div className="text-[12px] text-[#5f6368]">External emails and messages stay in triage until approved.</div>
              </div>
              <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} className="h-4 w-4 accent-[#141414]" />
            </label>
            <div className="pt-2 flex justify-end">
              <button type="submit" className="mt-btn primary">Save settings</button>
            </div>
          </div>
        </div>
      </form>

      <div className="grid gap-6 md:grid-cols-12 items-start">
        <div className="md:col-span-4 space-y-1">
          <h2 className="text-[16px] font-semibold">Data portability & deletion</h2>
          <p className="text-[13px] text-[#5f6368]">Download a complete JSON export or permanently erase your account.</p>
        </div>
        <div className="md:col-span-8 mt-panel space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[14px] font-medium">Export all workspace data</div>
              <div className="text-[12px] text-[#5f6368]">Includes tasks, hackathons, projects, health, education, career, finance, and inbox records.</div>
            </div>
            <a href="/api/export" className="mt-btn">Download JSON</a>
          </div>
          <div className="pt-4 border-t border-[#f0f0f0] space-y-2">
            <div className="text-[14px] font-medium text-[#c4242a]">Delete account permanently</div>
            <p className="text-[12px] text-[#5f6368]">Type DELETE to permanently remove all your data from this workspace.</p>
            <div className="flex gap-2">
              <input
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                placeholder="Type DELETE"
                className="mt-input max-w-xs"
              />
              <button
                type="button"
                disabled={deleteConfirm !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="mt-btn text-[#c4242a] disabled:opacity-40"
              >
                Delete account
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
