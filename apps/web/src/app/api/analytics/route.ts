import { NextRequest, NextResponse } from 'next/server';
import { computeAnalyticsSummary, summarizeMonthlyFinance } from '@mytrack/business-logic';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const daysParam = Number(req.nextUrl.searchParams.get('days') || '7');
  const days = Number.isFinite(daysParam) && daysParam > 0 && daysParam <= 365 ? Math.round(daysParam) : 7;

  const [profile, gh, edu, fin, tasks, projects, hackathons] = await Promise.all([
    auth.repo.getProfile(auth.userId),
    auth.repo.getGoalsAndHabits(auth.userId),
    auth.repo.getEducationOverview(auth.userId),
    auth.repo.getFinanceOverview(auth.userId),
    auth.repo.listTasks(auth.userId),
    auth.repo.listProjects(auth.userId),
    auth.repo.listHackathons(auth.userId),
  ]);

  const summary = computeAnalyticsSummary({
    tasks,
    projects,
    hackathons,
    studySessions: edu.studySessions,
    habits: gh.habits,
    habitLogs: gh.habitLogs,
    transactions: fin.transactions,
    daysWindow: days,
    timezone: profile?.timezone,
  });

  const monthKey = new Date().toISOString().slice(0, 7);
  const financeSummary = summarizeMonthlyFinance({
    transactions: fin.transactions,
    budgets: fin.budgets,
    monthKey,
  });

  return NextResponse.json({ summary, financeSummary });
}
