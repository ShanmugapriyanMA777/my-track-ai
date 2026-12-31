'use client';

import React, { useEffect, useState } from 'react';
import { formatCurrency } from '@mytrack/ui';
import { MinimalBarChart, MinimalLineChart } from '@/components/MinimalCharts';

interface AnalyticsResponse {
  summary: {
    windowDays: number;
    completedTasks: number;
    totalTasks: number;
    taskCompletionRatePct: number;
    avgProjectProgressPct: number;
    activeProjectsCount: number;
    hackathonsCount: number;
    totalStudyHours: number;
    habitCheckins: number;
    activeHabitsCount: number;
    dailySeries: Array<{ date: string; tasksCompleted: number; studyMinutes: number; expense: number }>;
  };
  financeSummary: {
    totalIncome: number;
    totalExpense: number;
    netSavings: number;
  };
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(7);
  const [customDays, setCustomDays] = useState('14');
  const [data, setData] = useState<AnalyticsResponse | null>(null);

  useEffect(() => {
    fetch(`/api/analytics?days=${days}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d));
  }, [days]);

  const series = data?.summary.dailySeries || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Analytics</h1>
          <p className="text-[14px] text-[#5f6368]">Unified metrics computed directly from your tasks, study sessions, projects, and finances.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Daily (7d)', value: 7 },
            { label: 'Weekly (30d)', value: 30 },
            { label: 'Monthly (90d)', value: 90 },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDays(opt.value)}
              className={`mt-btn h-8 text-[13px] ${days === opt.value ? 'primary' : ''}`}
            >
              {opt.label}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDays(Math.max(1, Math.min(365, Number(customDays) || 14)));
            }}
            className="flex items-center gap-1"
          >
            <input
              type="number"
              min={1}
              max={365}
              value={customDays}
              onChange={(e) => setCustomDays(e.target.value)}
              aria-label="Custom date range in days"
              className="h-8 w-16 rounded border border-[#d4d4d4] px-2 text-[13px] num bg-white"
            />
            <button type="submit" className="mt-btn h-8 text-[12px]">Apply</button>
          </form>
        </div>
      </div>

      <section className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Task completion rate</div>
          <div className="mt-1 text-[26px] font-medium num">{data?.summary.taskCompletionRatePct ?? 0}%</div>
          <div className="text-[12px] text-[#6b6b6b] num">
            {data?.summary.completedTasks ?? 0} of {data?.summary.totalTasks ?? 0} tasks
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Study hours ({days}d)</div>
          <div className="mt-1 text-[26px] font-medium num">{data?.summary.totalStudyHours ?? 0} hrs</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Avg project progress</div>
          <div className="mt-1 text-[26px] font-medium num">{data?.summary.avgProjectProgressPct ?? 0}%</div>
          <div className="text-[12px] text-[#6b6b6b] num">{data?.summary.activeProjectsCount ?? 0} active</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Monthly net balance</div>
          <div className="mt-1 text-[26px] font-bold num">{formatCurrency(data?.financeSummary.netSavings ?? 0)}</div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-2">
          <h2 className="text-[16px] font-semibold">Tasks completed per day</h2>
          <MinimalLineChart
            labels={series.map((d) => d.date.slice(5))}
            values={series.map((d) => d.tasksCompleted)}
            ariaLabel="Daily tasks completed trend"
          />
        </section>

        <section className="lg:col-span-6 mt-panel space-y-2">
          <h2 className="text-[16px] font-semibold">Study minutes per day</h2>
          <MinimalBarChart
            labels={series.map((d) => d.date.slice(5))}
            values={series.map((d) => d.studyMinutes)}
            unit="m"
            ariaLabel="Daily study minutes"
          />
        </section>
      </div>
    </div>
  );
}
