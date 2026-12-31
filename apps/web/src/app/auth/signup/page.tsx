'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { COMMON_TIMEZONES } from '@mytrack/ui';

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: fullName, email, password, timezone }),
      });
      const data = (await res.json()) as { error?: string; needsEmailConfirmation?: boolean };
      if (!res.ok) {
        setError(data.error || 'Could not create account');
        setLoading(false);
        return;
      }
      if (data.needsEmailConfirmation) {
        setConfirmationSent(true);
        setLoading(false);
        return;
      }
      router.push('/onboarding');
      router.refresh();
    } catch {
      setError('Network error while creating account.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100svh] bg-[#f8f8f8] flex items-center justify-center p-4">
      <div className="w-full max-w-md mt-panel space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 mb-3">
            <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="28" height="28" rx="7" fill="#141414" />
              <path d="M8 21L13.5 11.5L18 17.5L24 9.5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="9.5" r="2.3" fill="#1d5fbf" />
            </svg>
            <span className="font-semibold text-[14px]">MyTrack AI</span>
          </div>
          <h1 className="text-[24px] font-semibold tracking-tight">Create account</h1>
          <p className="text-[14px] text-[#5f6368]">Your Life. Your Goals. One Intelligent Track.</p>
        </div>

        {confirmationSent ? (
          <div className="space-y-4">
            <div className="rounded-md border border-[#b7e4c7] bg-[#dcfae5] px-4 py-3 text-[13px] text-[#04250e]">
              Account created for <span className="font-semibold">{email}</span>. Open the confirmation email from Supabase to verify your account, then sign in.
            </div>
            <Link href="/auth/login" className="mt-btn primary w-full h-10">
              Go to Sign in
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-md border border-[#f5c2c7] bg-[#ffedea] px-3 py-2 text-[13px] text-[#831c1e]">
                {error}
              </div>
            )}

            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="fullName" className="block text-[13px] font-medium">
                  Full name
                </label>
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Mehta"
                  className="mt-input"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-[13px] font-medium">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@domain.com"
                  className="mt-input"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-[13px] font-medium">
                  Password (minimum 8 characters)
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="mt-input"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="timezone" className="block text-[13px] font-medium">
                  Primary timezone
                </label>
                <select
                  id="timezone"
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

              <button type="submit" disabled={loading} className="mt-btn primary w-full h-10">
                {loading ? 'Creating workspace...' : 'Create workspace'}
              </button>
            </form>
          </>
        )}

        <div className="pt-3 border-t border-[#f0f0f0] text-[13px] text-[#5f6368] flex justify-between">
          <span>Already registered?</span>
          <Link href="/auth/login" className="font-medium text-[#0a0a0a] hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
