'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COMMON_TIMEZONES } from '@mytrack/ui';

export default function OnboardingPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [focusTarget, setFocusTarget] = useState(240);
  const [waterTarget, setWaterTarget] = useState(2500);
  const [healthPrivacyLocked, setHealthPrivacyLocked] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.profile) {
          setFullName(data.profile.full_name || '');
          setRoleTitle(data.profile.role_title || '');
          setTimezone(data.profile.timezone || 'Asia/Kolkata');
          setHealthPrivacyLocked(Boolean(data.profile.health_privacy_locked));
        }
        if (data?.preferences) {
          setFocusTarget(data.preferences.daily_focus_target_minutes ?? 240);
          setWaterTarget(data.preferences.daily_water_target_ml ?? 2500);
        }
      })
      .catch(() => {});
  }, []);

  async function completeOnboarding(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: {
            full_name: fullName,
            role_title: roleTitle || null,
            timezone,
            health_privacy_locked: healthPrivacyLocked,
            onboarding_completed: true,
          },
          preferences: {
            timezone,
            daily_focus_target_minutes: Number(focusTarget),
            daily_water_target_ml: Number(waterTarget),
          },
        }),
      });
      router.push('/overview');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[100svh] bg-[#f8f8f8] flex items-center justify-center p-4">
      <div className="w-full max-w-xl mt-panel space-y-6">
        <div className="space-y-1">
          <h1 className="text-[24px] font-semibold tracking-tight">Workspace setup</h1>
          <p className="text-[14px] text-[#5f6368]">
            Configure your timezone, daily targets, and privacy controls before entering MyTrack AI.
          </p>
        </div>

        <form onSubmit={completeOnboarding} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ob-name" className="block text-[13px] font-medium">
                Display name
              </label>
              <input
                id="ob-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-input"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ob-role" className="block text-[13px] font-medium">
                Current focus (student, engineer, founder)
              </label>
              <input
                id="ob-role"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="B.Tech CS & Full-Stack Builder"
                className="mt-input"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="ob-tz" className="block text-[13px] font-medium">
                Timezone
              </label>
              <select
                id="ob-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-input"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ob-focus" className="block text-[13px] font-medium">
                Daily focus target (min)
              </label>
              <input
                id="ob-focus"
                type="number"
                min={0}
                max={720}
                value={focusTarget}
                onChange={(e) => setFocusTarget(Number(e.target.value))}
                className="mt-input num"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ob-water" className="block text-[13px] font-medium">
                Daily water target (ml)
              </label>
              <input
                id="ob-water"
                type="number"
                min={0}
                max={6000}
                value={waterTarget}
                onChange={(e) => setWaterTarget(Number(e.target.value))}
                className="mt-input num"
              />
            </div>
          </div>

          <div className="rounded-md border border-[#e6e6e6] bg-[#f8f8f8] p-3.5 flex items-start justify-between gap-4">
            <div>
              <div className="text-[14px] font-medium">Separate health record privacy lock</div>
              <p className="text-[12px] text-[#5f6368] mt-0.5">
                Keep personal biometrics, sleep, and nutrition hidden from general dashboard summaries until unlocked.
              </p>
            </div>
            <input
              type="checkbox"
              checked={healthPrivacyLocked}
              onChange={(e) => setHealthPrivacyLocked(e.target.checked)}
              aria-label="Enable separate health privacy lock"
              className="mt-1 h-4 w-4 accent-[#141414]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="submit" disabled={saving} className="mt-btn primary h-10 px-5">
              {saving ? 'Saving workspace...' : 'Finish setup & open Overview'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
