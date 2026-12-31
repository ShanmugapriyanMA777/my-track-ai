'use client';

import React, { useEffect, useState } from 'react';
import { calculateGoalCompletionPct } from '@mytrack/business-logic';
import type { Goal, GoalHorizon, Habit, HabitLog } from '@mytrack/types';

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([]);
  const [goalReport, setGoalReport] = useState<string | null>(null);

  const [goalTitle, setGoalTitle] = useState('');
  const [horizon, setHorizon] = useState<GoalHorizon>('monthly');
  const [targetVal, setTargetVal] = useState('100');
  const [unit, setUnit] = useState('%');
  const [habitTitle, setHabitTitle] = useState('');
  const [freq, setFreq] = useState<'daily' | 'weekly'>('daily');

  async function load() {
    const res = await fetch('/api/goals');
    if (res.ok) {
      const data = await res.json();
      setGoals(data.goals || []);
      setHabits(data.habits || []);
      setHabitLogs(data.habitLogs || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    await fetch('/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: goalTitle.trim(),
        horizon,
        target_value: Number(targetVal) || 100,
        unit: unit.trim() || '%',
      }),
    });
    setGoalTitle('');
    await load();
  }

  async function createHabit(e: React.FormEvent) {
    e.preventDefault();
    if (!habitTitle.trim()) return;
    await fetch('/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'habit',
        title: habitTitle.trim(),
        frequency: freq,
      }),
    });
    setHabitTitle('');
    await load();
  }

  async function checkInHabit(habitId: string) {
    await fetch('/api/goals', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'habit_checkin', habitId }),
    });
    await load();
  }

  async function updateGoal(goalId: string, nextVal: number) {
    await fetch('/api/goals', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goalId, current_value: nextVal }),
    });
    await load();
  }

  async function fetchGoalReport() {
    const res = await fetch('/api/automations/run?mode=goal_summary');
    if (res.ok) {
      const data = await res.json();
      setGoalReport(data.summary || '');
    }
  }

  const todayKey = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Goals & Habits</h1>
          <p className="text-[14px] text-[#5f6368]">Daily and weekly habits, streaks, monthly objectives, and long-term milestones.</p>
        </div>
        <button type="button" onClick={fetchGoalReport} className="mt-btn primary">
          Goal Pace Report
        </button>
      </div>

      {goalReport && (
        <div className="mt-panel">
          <div className="text-[13px] font-semibold text-[#1d5fbf] mb-1">Goal & habit pacing report</div>
          <pre className="whitespace-pre-wrap text-[13px] font-sans">{goalReport}</pre>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Habits & streak calendar</h2>
          <form onSubmit={createHabit} className="flex flex-wrap gap-2">
            <input value={habitTitle} onChange={(e) => setHabitTitle(e.target.value)} placeholder="Daily LeetCode / 30m reading" className="mt-input flex-1" />
            <select value={freq} onChange={(e) => setFreq(e.target.value as 'daily' | 'weekly')} className="mt-input w-auto">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            <button type="submit" className="mt-btn primary">Add habit</button>
          </form>

          {habits.length === 0 ? (
            <p className="text-[13px] text-[#5f6368]">No habits added yet.</p>
          ) : (
            <ul className="divide-y divide-[#f0f0f0]">
              {habits.map((h) => {
                const doneToday = habitLogs.some((l) => l.habit_id === h.id && l.log_date === todayKey && l.completed_count > 0);
                return (
                  <li key={h.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[14px] font-medium">{h.title}</div>
                      <div className="text-[12px] text-[#5f6368] num">
                        {h.frequency} · Current streak {h.current_streak}d · Best {h.best_streak}d
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => checkInHabit(h.id)}
                      className={`mt-btn h-8 text-[12px] ${doneToday ? 'primary' : ''}`}
                    >
                      {doneToday ? 'Checked in today' : 'Check in'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Goals ({goals.length})</h2>
          <form onSubmit={createGoal} className="grid gap-2 sm:grid-cols-12">
            <input value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder="Launch 2 full-stack projects" className="mt-input sm:col-span-5" />
            <select value={horizon} onChange={(e) => setHorizon(e.target.value as GoalHorizon)} className="mt-input sm:col-span-3">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="long_term">Long-term</option>
            </select>
            <input type="number" value={targetVal} onChange={(e) => setTargetVal(e.target.value)} className="mt-input sm:col-span-2 num" />
            <button type="submit" className="mt-btn primary sm:col-span-2">Add</button>
          </form>

          {goals.length === 0 ? (
            <p className="text-[13px] text-[#5f6368]">No goals configured yet.</p>
          ) : (
            <div className="space-y-3">
              {goals.map((g) => {
                const pct = calculateGoalCompletionPct(g);
                return (
                  <div key={g.id} className="rounded-md border border-[#e6e6e6] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-medium">{g.title}</div>
                        <div className="text-[12px] text-[#5f6368] capitalize">{g.horizon.replace('_', '-')}</div>
                      </div>
                      <span className="num text-[13px] font-semibold">
                        {g.current_value} / {g.target_value} {g.unit} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#f0f0f0]">
                      <div className="h-full rounded-full bg-[#1d5fbf]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => updateGoal(g.id, Math.min(g.target_value, g.current_value + Math.max(1, Math.round(g.target_value * 0.1))))}
                        className="mt-btn h-7 px-2 text-[12px]"
                      >
                        +10% progress
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
