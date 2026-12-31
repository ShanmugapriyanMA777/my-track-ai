'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInUserTimezone, getCountdownSummary } from '@mytrack/business-logic';
import { HACKATHON_STATUS_LABELS, PROJECT_STATUS_LABELS } from '@mytrack/ui';
import type { DashboardSnapshot } from '@mytrack/types';

export default function OverviewPage() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowText, setNowText] = useState('');
  const [ruleReport, setRuleReport] = useState<{
    dailyText: string;
    weeklyText: string;
    createdRemindersCount: number;
    updatedProjectsCount: number;
  } | null>(null);
  const [runningRules, setRunningRules] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/dashboard');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Unable to load dashboard snapshot.');
      }
      setSnapshot(data as DashboardSnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  async function runDailyAutomationCheck() {
    setRunningRules(true);
    try {
      const res = await fetch('/api/automations/run', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setRuleReport({
          dailyText: data.report?.dailyReport?.summaryText || '',
          weeklyText: data.report?.weeklyReport?.summaryText || '',
          createdRemindersCount: data.createdRemindersCount || 0,
          updatedProjectsCount: data.updatedProjectsCount || 0,
        });
        await loadDashboard();
      }
    } finally {
      setRunningRules(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'auto_sync_if_stale' }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res?.synced && res?.result?.itemsCreated > 0) {
          void loadDashboard();
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const tz = snapshot?.profile?.timezone || 'Asia/Kolkata';
    const updateClock = () => {
      setNowText(
        new Intl.DateTimeFormat('en-IN', {
          timeZone: tz,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date())
      );
    };
    updateClock();
    const id = setInterval(updateClock, 30_000);
    return () => clearInterval(id);
  }, [snapshot?.profile?.timezone]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Overview</h1>
            <p className="text-[14px] text-[#5f6368]">Loading live workspace telemetry...</p>
          </div>
        </div>
        <div className="mt-kpis">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="mt-kpi space-y-2">
              <div className="h-3.5 w-24 rounded bg-[#eeeeee]" />
              <div className="h-7 w-16 rounded bg-[#eeeeee]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="mt-panel space-y-3">
        <h1 className="text-[24px] font-semibold tracking-tight">Overview</h1>
        <p className="text-[14px] text-[#831c1e]">{error || 'Unable to load workspace overview.'}</p>
        <button type="button" onClick={loadDashboard} className="mt-btn">
          Retry
        </button>
      </div>
    );
  }

  const tz = snapshot.profile?.timezone || 'Asia/Kolkata';
  const greetingName = snapshot.profile?.full_name?.split(' ')[0] || 'there';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-[#0a0a0a]">
            Overview · {greetingName}
          </h1>
          <p className="text-[14px] text-[#5f6368] num mt-0.5">
            {nowText} ({tz})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/planner" className="mt-btn">
            Open Planner
          </Link>
          <button type="button" onClick={runDailyAutomationCheck} disabled={runningRules} className="mt-btn primary">
            {runningRules ? 'Running check...' : 'Run Daily Check'}
          </button>
        </div>
      </div>

      {ruleReport && (
        <section className="mt-panel space-y-2 border-[#1d5fbf]/40">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#1d5fbf]">Daily & Weekly Rule Automation Report</h2>
            <button type="button" onClick={() => setRuleReport(null)} className="text-[12px] text-[#5f6368]">
              Dismiss
            </button>
          </div>
          <p className="text-[13px] text-[#0a0a0a]">{ruleReport.dailyText}</p>
          <p className="text-[13px] text-[#5f6368]">{ruleReport.weeklyText}</p>
          <div className="text-[12px] text-[#5f6368] num">
            Generated {ruleReport.createdRemindersCount} reminder(s) · Auto-completed {ruleReport.updatedProjectsCount} project(s)
          </div>
        </section>
      )}

      {/* 4-cell KPI Strip (no icon tiles, no sparklines, honest real numbers) */}
      <section aria-label="Daily metrics" className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Daily productivity score</div>
          <div className="mt-1.5 text-[28px] leading-tight font-medium tracking-tight num">
            {snapshot.productivityScore}
            <span className="text-[15px] text-[#5f6368] ml-0.5">/100</span>
          </div>
          <div className="mt-1 text-[12px] text-[#6b6b6b]">Tasks, habits & focus today</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Tasks completed today</div>
          <div className="mt-1.5 text-[28px] leading-tight font-medium tracking-tight num">
            {snapshot.tasksCompletedToday}
            <span className="text-[15px] text-[#5f6368] ml-1.5">
              · {snapshot.tasksPending} pending
            </span>
          </div>
          <div className="mt-1 text-[12px] text-[#6b6b6b] num">
            {snapshot.overdueTasksCount > 0 ? (
              <span className="text-[#c4242a] font-medium">{snapshot.overdueTasksCount} overdue</span>
            ) : (
              `${snapshot.dailyCompletionRatePct}% daily completion rate`
            )}
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Active hackathons & projects</div>
          <div className="mt-1.5 text-[28px] leading-tight font-medium tracking-tight num">
            {snapshot.activeHackathons.length}
            <span className="text-[15px] text-[#5f6368] ml-1.5">
              · {snapshot.activeProjects.length} project{snapshot.activeProjects.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="mt-1 text-[12px] text-[#6b6b6b]">In-flight deliverables</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Goal completion average</div>
          <div className="mt-1.5 text-[28px] leading-tight font-medium tracking-tight num">
            {snapshot.goalsSummary.averageProgressPct}%
            <span className="text-[15px] text-[#5f6368] ml-1.5">
              ({snapshot.goalsSummary.activeCount} active)
            </span>
          </div>
          <div className="mt-1 text-[12px] text-[#6b6b6b]">
            {snapshot.pendingApprovalsCount > 0 ? (
              <Link href="/inbox" className="text-[#1d5fbf] font-medium hover:underline">
                {snapshot.pendingApprovalsCount} inbox item{snapshot.pendingApprovalsCount === 1 ? '' : 's'} to review
              </Link>
            ) : (
              'Inbox triage clear'
            )}
          </div>
        </div>
      </section>

      {/* Row 1: Deadlines + Today's Schedule (8 cols) & Insights + Reminders (4 cols) */}
      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-8 mt-panel space-y-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold">Upcoming deadlines & today&apos;s schedule</h2>
              <p className="text-[12px] text-[#6b6b6b]">Sorted chronologically across tasks, hackathons, exams, and career</p>
            </div>
            <Link href="/planner" className="text-[13px] font-medium text-[#1d5fbf] hover:underline">
              View planner
            </Link>
          </header>

          {snapshot.upcomingDeadlines.length === 0 && snapshot.todaySchedule.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#d4d4d4] p-6 text-center space-y-2">
              <div className="text-[14px] font-medium">No deadlines or schedule blocks yet</div>
              <p className="text-[13px] text-[#5f6368]">
                Add your first task in Planner, track an upcoming hackathon, or import an email in Communication Inbox.
              </p>
              <div className="pt-1 flex justify-center gap-2">
                <Link href="/planner" className="mt-btn">Add task</Link>
                <Link href="/hackathons" className="mt-btn">Add hackathon</Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {snapshot.todaySchedule.length > 0 && (
                <div>
                  <div className="text-[12px] font-medium text-[#5f6368] mb-2">Today&apos;s schedule</div>
                  <div className="divide-y divide-[#f0f0f0] border border-[#e6e6e6] rounded-md">
                    {snapshot.todaySchedule.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                        <span className="font-medium truncate">{ev.title}</span>
                        <span className="text-[#5f6368] num shrink-0">
                          {formatInUserTimezone(ev.start_at, tz, { timeStyle: 'short' })} –{' '}
                          {formatInUserTimezone(ev.end_at, tz, { timeStyle: 'short' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {snapshot.upcomingDeadlines.length > 0 && (
                <>
                  {/* Mobile 2-line list rows (no clipped table columns on 390px) */}
                  <ul className="md:hidden divide-y divide-[#f0f0f0] border-t border-[#f0f0f0]">
                    {snapshot.upcomingDeadlines.slice(0, 6).map((d) => {
                      const cd = getCountdownSummary(d.due_at);
                      return (
                        <li key={`mob-${d.source_module}-${d.id}`} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium truncate">{d.title}</div>
                            <div className="text-[12px] text-[#5f6368] capitalize mt-0.5">
                              {d.source_module} · {d.status.replace(/_/g, ' ')}
                            </div>
                          </div>
                          <span className={`text-[13px] num shrink-0 ${cd.isUrgent ? 'text-[#c4242a] font-medium' : 'text-[#5f6368]'}`}>
                            {cd.label}
                          </span>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Desktop/Tablet Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="mt-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Module</th>
                          <th>Status</th>
                          <th className="num">Countdown</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.upcomingDeadlines.slice(0, 6).map((d) => {
                          const cd = getCountdownSummary(d.due_at);
                          return (
                            <tr key={`${d.source_module}-${d.id}`}>
                              <td className="font-medium">{d.title}</td>
                              <td className="text-[#5f6368] capitalize">{d.source_module}</td>
                              <td>
                                <span className="mt-pill">{d.status.replace(/_/g, ' ')}</span>
                              </td>
                              <td className="num">
                                <span className={cd.isUrgent ? 'text-[#c4242a] font-medium' : 'text-[#5f6368]'}>
                                  {cd.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 mt-panel space-y-4">
          <header className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Rule alerts & notifications</h2>
            <Link href="/inbox" className="text-[12px] text-[#1d5fbf] hover:underline">
              Inbox
            </Link>
          </header>

          {snapshot.alerts.length === 0 && snapshot.upcomingReminders.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#d4d4d4] p-5 text-[13px] text-[#5f6368]">
              No rule alerts right now. Overdue tasks, incomplete hackathon checklists, and pending inbox confirmations surface here automatically.
            </div>
          ) : (
            <div className="space-y-2.5">
              {snapshot.alerts.map((ins) => (
                <div key={ins.id} className="rounded-md border border-[#e6e6e6] bg-[#f8f8f8] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">{ins.title}</span>
                    <span className={`mt-pill ${ins.severity === 'attention' ? 'warn' : 'accent'}`}>
                      {ins.category}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#5f6368]">{ins.summary}</p>
                  {ins.action_href && (
                    <Link href={ins.action_href} className="inline-block text-[12px] font-medium text-[#1d5fbf] hover:underline pt-0.5">
                      {ins.action_label || 'Open'}
                    </Link>
                  )}
                </div>
              ))}

              {snapshot.upcomingReminders.slice(0, 3).map((rem) => (
                <div key={rem.id} className="rounded-md border border-[#e6e6e6] p-3 text-[13px]">
                  <div className="font-medium">{rem.title}</div>
                  <div className="text-[12px] text-[#5f6368] num mt-0.5">
                    Reminder: {formatInUserTimezone(rem.remind_at, tz)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 2: Active Hackathons + Projects (6 cols) & Health + Goals + Recent Activity (6 cols) */}
      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-4">
          <header className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Hackathons & projects</h2>
            <div className="flex gap-3 text-[12px]">
              <Link href="/hackathons" className="text-[#1d5fbf] hover:underline">Hackathons</Link>
              <Link href="/projects" className="text-[#1d5fbf] hover:underline">Projects</Link>
            </div>
          </header>

          {snapshot.activeHackathons.length === 0 && snapshot.activeProjects.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#d4d4d4] p-5 text-[13px] text-[#5f6368]">
              No active hackathons or engineering projects yet. Create one to monitor rounds, milestones, and deliverables.
            </div>
          ) : (
            <div className="space-y-4">
              {snapshot.activeHackathons.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[#5f6368]">Active hackathons</div>
                  {snapshot.activeHackathons.map((h) => (
                    <Link
                      key={h.id}
                      href={`/hackathons/${h.id}`}
                      className="flex items-center justify-between rounded-md border border-[#e6e6e6] px-3 py-2.5 hover:bg-[#f8f8f8]"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium truncate">{h.name}</div>
                        <div className="text-[12px] text-[#5f6368] truncate">
                          {h.organizer} · {h.current_round || 'Round 1'}
                        </div>
                      </div>
                      <span className="mt-pill accent ml-2">{HACKATHON_STATUS_LABELS[h.status] || h.status}</span>
                    </Link>
                  ))}
                </div>
              )}

              {snapshot.activeProjects.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[#5f6368]">Project progress</div>
                  {snapshot.activeProjects.map((p) => (
                    <Link
                      key={p.id}
                      href={`/projects/${p.id}`}
                      className="block rounded-md border border-[#e6e6e6] px-3 py-2.5 hover:bg-[#f8f8f8]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-medium truncate">{p.name}</span>
                        <span className="num text-[#5f6368]">
                          {PROJECT_STATUS_LABELS[p.status] || p.status} · {p.progress_percentage}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#f0f0f0]">
                        <div
                          className="h-full rounded-full bg-[#1d5fbf]"
                          style={{ width: `${p.progress_percentage}%` }}
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 mt-panel space-y-4">
          <header className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Health summary & recent activity</h2>
            <Link href="/health" className="text-[12px] text-[#1d5fbf] hover:underline">
              Open Health
            </Link>
          </header>

          {snapshot.healthSummary.isLocked ? (
            <div className="rounded-md border border-[#e6e6e6] bg-[#f8f8f8] p-3 flex items-center justify-between gap-3 text-[13px]">
              <div>
                <div className="font-medium">Health records locked by privacy control</div>
                <div className="text-[12px] text-[#5f6368]">Unlock in Health or Settings to display biometrics on Overview.</div>
              </div>
              <Link href="/health" className="mt-btn h-8 text-[12px]">
                Manage
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 rounded-md border border-[#e6e6e6] p-3 text-[13px] num">
              <div>
                <div className="text-[12px] text-[#5f6368]">Water today</div>
                <div className="font-medium mt-0.5">
                  {snapshot.healthSummary.todayWaterMl} / {snapshot.healthSummary.waterTargetMl} ml
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[#5f6368]">Last sleep</div>
                <div className="font-medium mt-0.5">
                  {snapshot.healthSummary.lastSleepHours !== null ? `${snapshot.healthSummary.lastSleepHours} hrs` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-[#5f6368]">Workouts (7d)</div>
                <div className="font-medium mt-0.5">{snapshot.healthSummary.workoutsThisWeek}</div>
              </div>
            </div>
          )}

          <div>
            <div className="text-[12px] font-medium text-[#5f6368] mb-2">Recent activities</div>
            {snapshot.recentActivities.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#d4d4d4] p-4 text-[13px] text-[#5f6368]">
                No recorded events yet. Activity updates automatically as you complete tasks, study sessions, and workouts.
              </div>
            ) : (
              <ul className="divide-y divide-[#f0f0f0] text-[13px]">
                {snapshot.recentActivities.slice(0, 6).map((act) => (
                  <li key={act.id} className="py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-medium truncate block">{act.title}</span>
                      <span className="text-[11px] text-[#6b6b6b] capitalize">{act.module}</span>
                    </div>
                    <span className="text-[12px] text-[#6b6b6b] num shrink-0">
                      {formatInUserTimezone(act.occurred_at, tz, { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
