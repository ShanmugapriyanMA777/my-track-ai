'use client';

import React, { useEffect, useState } from 'react';
import { formatInUserTimezone } from '@mytrack/business-logic';
import { MinimalBarChart } from '@/components/MinimalCharts';
import type { HealthLog, NutritionLog, SleepLog, WaterLog, Workout } from '@mytrack/types';

export default function HealthPage() {
  const [isPrivacyLocked, setIsPrivacyLocked] = useState(true);
  const [healthLogs, setHealthLogs] = useState<HealthLog[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>([]);
  const [nutritionLogs, setNutritionLogs] = useState<NutritionLog[]>([]);
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>([]);

  const [weightKg, setWeightKg] = useState('');
  const [workoutTitle, setWorkoutTitle] = useState('');
  const [workoutMins, setWorkoutMins] = useState('35');
  const [waterMl, setWaterMl] = useState('500');
  const [foodName, setFoodName] = useState('');
  const [calories, setCalories] = useState('450');
  const [sleepHours, setSleepHours] = useState('7.5');

  async function load() {
    const res = await fetch('/api/health-wellness');
    if (res.ok) {
      const data = await res.json();
      setIsPrivacyLocked(Boolean(data.isPrivacyLocked));
      setHealthLogs(data.healthLogs || []);
      setWorkouts(data.workouts || []);
      setWaterLogs(data.waterLogs || []);
      setNutritionLogs(data.nutritionLogs || []);
      setSleepLogs(data.sleepLogs || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function togglePrivacy(locked: boolean) {
    await fetch('/api/health-wellness', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_privacy', locked }),
    });
    await load();
  }

  async function logEntry(payload: Record<string, unknown>) {
    await fetch('/api/health-wellness', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await load();
  }

  const todayWater = waterLogs
    .filter((w) => w.logged_at.slice(0, 10) === new Date().toISOString().slice(0, 10))
    .reduce((acc, w) => acc + w.amount_ml, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Health & Wellness</h1>
          <p className="text-[14px] text-[#5f6368]">
            Private wellness logs for weight, workouts, nutrition, hydration, and sleep.
          </p>
        </div>
        <button type="button" onClick={() => togglePrivacy(!isPrivacyLocked)} className="mt-btn">
          {isPrivacyLocked ? 'Privacy locked on Overview (Unlock)' : 'Privacy unlocked (Lock records)'}
        </button>
      </div>

      <div className="rounded-md border border-[#e6e6e6] bg-white px-4 py-2.5 text-[12px] text-[#5f6368]">
        Informational wellness tracking only. MyTrack AI observations are not medical diagnoses or clinical advice.
      </div>

      <section className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Latest weight</div>
          <div className="mt-1 text-[26px] font-medium num">
            {healthLogs.find((h) => h.weight_kg !== null)?.weight_kg ?? '—'} <small className="text-[14px] text-[#5f6368]">kg</small>
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Water today</div>
          <div className="mt-1 text-[26px] font-medium num">
            {todayWater} <small className="text-[14px] text-[#5f6368]">ml</small>
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Workouts logged</div>
          <div className="mt-1 text-[26px] font-medium num">{workouts.length}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Latest sleep</div>
          <div className="mt-1 text-[26px] font-medium num">
            {sleepLogs[0]?.duration_hours ?? '—'} <small className="text-[14px] text-[#5f6368]">hrs</small>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Quick wellness entries</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!weightKg) return;
                await logEntry({ kind: 'biometrics', logged_date: new Date().toISOString().slice(0, 10), weight_kg: Number(weightKg) });
                setWeightKg('');
              }}
              className="space-y-2 border border-[#e6e6e6] rounded-md p-3"
            >
              <div className="text-[13px] font-medium">Log weight (kg)</div>
              <div className="flex gap-2">
                <input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="68.5" className="mt-input num" />
                <button type="submit" className="mt-btn primary">Save</button>
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await logEntry({ kind: 'water', amount_ml: Number(waterMl) });
              }}
              className="space-y-2 border border-[#e6e6e6] rounded-md p-3"
            >
              <div className="text-[13px] font-medium">Log water intake (ml)</div>
              <div className="flex gap-2">
                <input type="number" value={waterMl} onChange={(e) => setWaterMl(e.target.value)} className="mt-input num" />
                <button type="submit" className="mt-btn primary">+ Water</button>
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!workoutTitle.trim()) return;
                await logEntry({ kind: 'workout', title: workoutTitle.trim(), duration_minutes: Number(workoutMins) });
                setWorkoutTitle('');
              }}
              className="space-y-2 border border-[#e6e6e6] rounded-md p-3"
            >
              <div className="text-[13px] font-medium">Log workout</div>
              <input value={workoutTitle} onChange={(e) => setWorkoutTitle(e.target.value)} placeholder="Run / Strength session" className="mt-input" />
              <div className="flex gap-2">
                <input type="number" value={workoutMins} onChange={(e) => setWorkoutMins(e.target.value)} className="mt-input num" />
                <button type="submit" className="mt-btn primary">Log</button>
              </div>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const now = new Date();
                const hrs = Number(sleepHours);
                const start = new Date(now.getTime() - hrs * 3600000);
                await logEntry({
                  kind: 'sleep',
                  sleep_start: start.toISOString(),
                  sleep_end: now.toISOString(),
                  duration_hours: hrs,
                });
              }}
              className="space-y-2 border border-[#e6e6e6] rounded-md p-3"
            >
              <div className="text-[13px] font-medium">Log sleep (hours)</div>
              <div className="flex gap-2">
                <input type="number" step="0.5" value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} className="mt-input num" />
                <button type="submit" className="mt-btn primary">Save</button>
              </div>
            </form>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!foodName.trim()) return;
              await logEntry({ kind: 'nutrition', meal_type: 'lunch', food_name: foodName.trim(), calories: Number(calories) });
              setFoodName('');
            }}
            className="flex flex-wrap gap-2 pt-1"
          >
            <input value={foodName} onChange={(e) => setFoodName(e.target.value)} placeholder="Meal description" className="mt-input max-w-xs" />
            <input type="number" value={calories} onChange={(e) => setCalories(e.target.value)} placeholder="kcal" className="mt-input w-28 num" />
            <button type="submit" className="mt-btn primary">Log meal</button>
          </form>
        </section>

        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Recent workouts & sleep chart</h2>
          <MinimalBarChart
            labels={sleepLogs.slice(0, 7).reverse().map((s) => s.sleep_end.slice(5, 10))}
            values={sleepLogs.slice(0, 7).reverse().map((s) => s.duration_hours)}
            unit="h"
            ariaLabel="Recent sleep duration hours"
          />
          <ul className="divide-y divide-[#f0f0f0] text-[13px]">
            {workouts.slice(0, 5).map((w) => (
              <li key={w.id} className="py-2 flex justify-between">
                <span className="font-medium">{w.title} ({w.duration_minutes}m)</span>
                <span className="text-[#6b6b6b] num">{formatInUserTimezone(w.performed_at)}</span>
              </li>
            ))}
            {nutritionLogs.slice(0, 3).map((n) => (
              <li key={n.id} className="py-2 flex justify-between">
                <span>{n.food_name} ({n.meal_type})</span>
                <span className="num text-[#5f6368]">{n.calories} kcal</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
