import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/server-context';

export default async function HomePage() {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect('/overview');
  }

  return (
    <div className="min-h-[100svh] bg-[#f8f8f8] text-[#0a0a0a] flex flex-col">
      <header className="border-b border-[#e6e6e6] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="28" height="28" rx="7" fill="#141414" />
              <path
                d="M8 21L13.5 11.5L18 17.5L24 9.5"
                stroke="#ffffff"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="24" cy="9.5" r="2.3" fill="#1d5fbf" />
            </svg>
            <span className="text-[15px] font-semibold tracking-tight">MyTrack AI</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="mt-btn">
              Sign in
            </Link>
            <Link href="/auth/signup" className="mt-btn primary">
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex-1 max-w-6xl w-full px-6 py-16">
        <div className="grid gap-12 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 space-y-5">
            <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-[#0a0a0a]">
              Your life, goals, and deadlines on one intelligent track.
            </h1>
            <p className="text-[16px] leading-relaxed text-[#5f6368] max-w-2xl">
              MyTrack AI unifies daily planning, hackathon rounds, engineering projects, education, career pipelines,
              health logs, personal finance, and rule-based communication triage with explicit approval controls.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/auth/signup" className="mt-btn primary h-10 px-5">
                Start personal workspace
              </Link>
              <Link href="/auth/login" className="mt-btn h-10 px-5">
                Sign in to existing track
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 mt-panel space-y-4">
            <h2 className="text-[16px] font-semibold">Core architecture guarantees</h2>
            <ul className="divide-y divide-[#f0f0f0] text-[14px]">
              <li className="py-2.5 flex justify-between gap-4">
                <span className="font-medium">Database isolation</span>
                <span className="text-[#5f6368]">PostgreSQL RLS & user-scoped tools</span>
              </li>
              <li className="py-2.5 flex justify-between gap-4">
                <span className="font-medium">Communication Inbox</span>
                <span className="text-[#5f6368]">Approval-first triage & conflict alerts</span>
              </li>
              <li className="py-2.5 flex justify-between gap-4">
                <span className="font-medium">Timezone accuracy</span>
                <span className="text-[#5f6368]">UTC storage · Asia/Kolkata default</span>
              </li>
              <li className="py-2.5 flex justify-between gap-4">
                <span className="font-medium">Integrations</span>
                <span className="text-[#5f6368]">Gmail OAuth, Unstop, WhatsApp, GitHub</span>
              </li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}
