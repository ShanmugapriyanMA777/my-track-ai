'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  FolderKanban,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  Settings,
  Target,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import { QuickVoiceCaptureModal } from './QuickVoiceCaptureModal';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  group: 'Core' | 'Domains' | 'Automation';
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', href: '/overview', icon: LayoutDashboard, group: 'Core' },
  { label: 'Planner', href: '/planner', icon: Calendar, group: 'Core' },
  { label: 'Hackathons', href: '/hackathons', icon: Trophy, group: 'Domains' },
  { label: 'Projects', href: '/projects', icon: FolderKanban, group: 'Domains' },
  { label: 'Communication Inbox', href: '/inbox', icon: Inbox, group: 'Automation' },
  { label: 'Health', href: '/health', icon: Activity, group: 'Domains' },
  { label: 'Education', href: '/education', icon: BookOpen, group: 'Domains' },
  { label: 'Career', href: '/career', icon: Briefcase, group: 'Domains' },
  { label: 'Finance', href: '/finance', icon: Wallet, group: 'Domains' },
  { label: 'Goals', href: '/goals', icon: Target, group: 'Domains' },
  { label: 'Analytics', href: '/analytics', icon: BarChart3, group: 'Automation' },
  { label: 'Integrations', href: '/integrations', icon: Plug, group: 'Automation' },
  { label: 'Settings', href: '/settings', icon: Settings, group: 'Automation' },
];

export interface AppShellProps {
  children: React.ReactNode;
  userEmail?: string;
  userName?: string;
  timezone?: string;
  pendingInboxCount?: number;
  persistenceMode?: 'supabase' | 'local';
}

export function AppShell({
  children,
  userEmail,
  userName,
  timezone = 'Asia/Kolkata',
  pendingInboxCount = 0,
  persistenceMode = 'local',
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ module: string; id: string; title: string; subtitle: string; href: string }>
  >([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [reminders, setReminders] = useState<Array<{ id: string; title: string; remind_at: string; status: string }>>([]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.ok) {
          const data = (await res.json()) as {
            results: Array<{ module: string; id: string; title: string; subtitle: string; href: string }>;
          };
          setSearchResults(data.results || []);
        }
      } catch {
        // ignore transient search error
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  async function toggleNotifications() {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    if (next) {
      try {
        const res = await fetch('/api/reminders');
        if (res.ok) {
          const data = (await res.json()) as {
            reminders: Array<{ id: string; title: string; remind_at: string; status: string }>;
          };
          setReminders((data.reminders || []).filter((r) => r.status === 'scheduled').slice(0, 6));
        }
      } catch {
        // ignore
      }
    }
  }

  async function handleSignOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/auth/login');
    router.refresh();
  }

  const currentNav = NAV_ITEMS.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));

  return (
    <div className={`mt-shell ${collapsed ? 'is-collapsed' : ''}`}>
      {/* Mobile top bar */}
      <div className="mt-mobile-bar">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#d4d4d4] bg-white"
            aria-label="Open navigation menu"
          >
            <Menu className="h-4 w-4" strokeWidth={1.6} />
          </button>
          <span className="font-semibold text-[15px] tracking-tight">
            {currentNav?.label || 'MyTrack AI'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#e6e6e6] bg-[#f8f8f8]"
            aria-label="Open voice to text capture"
          >
            <Mic className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
          <Link
            href="/inbox"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#e6e6e6] bg-[#f8f8f8] px-2.5 text-[12px] font-medium"
          >
            <Inbox className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span className="num">{pendingInboxCount}</span>
          </Link>
        </div>
      </div>

      {/* Sidebar (desktop sticky + mobile drawer) */}
      <aside className={`mt-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Primary navigation">
        <div className="flex items-center justify-between gap-2 px-1 pb-3">
          <Link href="/overview" className="flex items-center gap-2.5 min-w-0" onClick={() => setMobileMenuOpen(false)}>
            <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" fill="none" aria-hidden="true">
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
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[14px] font-semibold tracking-tight text-[#0a0a0a] truncate">MyTrack AI</div>
                <div className="text-[11px] text-[#6b6b6b] truncate">{timezone}</div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-md text-[#5f6368] hover:bg-[#eeeeee]"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} /> : <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#d4d4d4]"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex flex-col gap-0.5 flex-1">
          {(['Core', 'Domains', 'Automation'] as const).map((group) => (
            <div key={group} className="mt-3 first:mt-1">
              {!collapsed && (
                <div className="px-2.5 pb-1 text-[12px] text-[#6b6b6b]">{group}</div>
              )}
              {NAV_ITEMS.filter((it) => it.group === group).map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className="mt-nav-item"
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                    {!collapsed && item.href === '/inbox' && pendingInboxCount > 0 && (
                      <span className="mt-pill accent num">{pendingInboxCount}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto pt-3 border-t border-[#e6e6e6] flex flex-col gap-1.5">
          {!collapsed && (
            <div className="px-2 py-1">
              <div className="text-[13px] font-medium text-[#0a0a0a] truncate">{userName || 'MyTrack Account'}</div>
              <div className="text-[11px] text-[#6b6b6b] truncate">{userEmail || 'Local Workspace'}</div>
              {persistenceMode === 'local' && (
                <div className="mt-1 text-[11px] text-[#6b6b6b]">Local SQLite storage active</div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-nav-item w-full text-left"
            title="Sign out"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex flex-col">
        {/* Purposeful top utility bar (search + reminders + timezone) */}
        <header className="hidden md:flex items-center justify-between gap-4 h-12 px-6 bg-[#f8f8f8] border-b border-[#e6e6e6]">
          <div className="relative w-full max-w-md">
            <Search className="h-3.5 w-3.5 text-[#6b6b6b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Search tasks, hackathons, projects, inbox..."
              aria-label="Global search"
              className="h-8 w-full rounded-md border border-[#d4d4d4] bg-white pl-8 pr-3 text-[13px] text-[#0a0a0a] placeholder:text-[#6b6b6b]"
            />
            {searchOpen && searchQuery.trim() && (
              <div
                className="absolute left-0 right-0 top-9 z-50 rounded-md border border-[#e6e6e6] bg-white p-1.5"
                style={{ boxShadow: '0 6px 20px rgba(0,0,0,0.08)' }}
              >
                <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[#6b6b6b]">
                  <span>Search results</span>
                  <button type="button" onClick={() => setSearchOpen(false)} className="hover:text-[#0a0a0a]">
                    Close
                  </button>
                </div>
                {searchResults.length === 0 ? (
                  <div className="px-2 py-3 text-[13px] text-[#5f6368]">No matching records found.</div>
                ) : (
                  <ul className="max-h-72 overflow-y-auto">
                    {searchResults.map((r) => (
                      <li key={`${r.module}-${r.id}`}>
                        <Link
                          href={r.href}
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className="flex items-center justify-between rounded px-2 py-1.5 text-[13px] hover:bg-[#f4f5f6]"
                        >
                          <span className="font-medium truncate">{r.title}</span>
                          <span className="text-[12px] text-[#6b6b6b] ml-2 shrink-0">
                            {r.module} · {r.subtitle}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 relative">
            <span className="text-[12px] text-[#5f6368] num">{timezone}</span>
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="mt-btn h-8 px-2.5 text-[13px]"
              aria-label="Voice to text quick capture"
            >
              <Mic className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Voice</span>
            </button>
            <button
              type="button"
              onClick={toggleNotifications}
              className="mt-btn h-8 px-2.5 text-[13px]"
              aria-label="Toggle reminders and notifications"
            >
              <Bell className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="num">
                {pendingInboxCount > 0 ? `${pendingInboxCount} pending` : 'Notifications'}
              </span>
            </button>
            {notificationsOpen && (
              <div
                className="absolute right-0 top-10 z-50 w-80 rounded-md border border-[#e6e6e6] bg-white p-3"
                style={{ boxShadow: '0 6px 20px rgba(0,0,0,0.08)' }}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#f0f0f0]">
                  <span className="text-[13px] font-semibold">Alerts & Reminders</span>
                  <button type="button" onClick={() => setNotificationsOpen(false)} className="text-[12px] text-[#6b6b6b]">
                    Close
                  </button>
                </div>
                <div className="mt-2 space-y-2 text-[13px]">
                  {pendingInboxCount > 0 && (
                    <Link
                      href="/inbox"
                      onClick={() => setNotificationsOpen(false)}
                      className="block rounded border border-[#e6e6e6] bg-[#f8f8f8] p-2 hover:bg-[#eeeeee]"
                    >
                      <span className="font-medium text-[#1d5fbf] num">{pendingInboxCount}</span> communication item
                      {pendingInboxCount === 1 ? '' : 's'} waiting for review in Inbox
                    </Link>
                  )}
                  {reminders.length === 0 ? (
                    <p className="text-[12px] text-[#6b6b6b] py-2">No scheduled reminders right now.</p>
                  ) : (
                    reminders.map((rem) => (
                      <div key={rem.id} className="border-b border-[#f0f0f0] pb-1.5 last:border-0">
                        <div className="font-medium">{rem.title}</div>
                        <div className="text-[11px] text-[#6b6b6b] num">{rem.remind_at.slice(0, 16).replace('T', ' ')} UTC</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="mt-canvas">{children}</main>
      </div>

      <QuickVoiceCaptureModal
        open={voiceModalOpen}
        timezone={timezone}
        onClose={() => setVoiceModalOpen(false)}
      />

      {/* Mobile bottom bar: Home · Planner · Projects · Inbox · More */}
      <nav className="mt-mobile-bottom" aria-label="Mobile navigation">
        {[
          { label: 'Home', href: '/overview', icon: LayoutDashboard },
          { label: 'Planner', href: '/planner', icon: Calendar },
          { label: 'Projects', href: '/projects', icon: FolderKanban },
          { label: 'Inbox', href: '/inbox', icon: Inbox },
        ].map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
                active ? 'text-[#0a0a0a] font-semibold' : 'text-[#5f6368]'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.6} />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] text-[#5f6368]"
        >
          <Menu className="h-4 w-4" strokeWidth={1.6} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
