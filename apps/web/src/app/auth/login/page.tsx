'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string; profile?: { onboarding_completed?: boolean } };
      if (!res.ok) {
        setError(data.error || 'Unable to sign in');
        setLoading(false);
        return;
      }
      if (data.profile && !data.profile.onboarding_completed) {
        router.push('/onboarding');
      } else {
        router.push('/overview');
      }
      router.refresh();
    } catch {
      setError('Network error while signing in.');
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
          <h1 className="text-[24px] font-semibold tracking-tight">Sign in</h1>
          <p className="text-[14px] text-[#5f6368]">Access your personal operating system.</p>
        </div>

        {error && (
          <div className="rounded-md border border-[#f5c2c7] bg-[#ffedea] px-3 py-2 text-[13px] text-[#831c1e]">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-[13px] font-medium">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="mt-input"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="block text-[13px] font-medium">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="mt-input"
            />
          </div>

          <button type="submit" disabled={loading} className="mt-btn primary w-full h-10">
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="pt-3 border-t border-[#f0f0f0] text-[13px] text-[#5f6368] flex justify-between">
          <span>New to MyTrack AI?</span>
          <Link href="/auth/signup" className="font-medium text-[#0a0a0a] hover:underline">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
}
