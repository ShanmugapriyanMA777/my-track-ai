import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(await auth.repo.getGoalsAndHabits(auth.userId));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    if (body.kind === 'habit') return NextResponse.json({ habit: await auth.repo.createHabit(auth.userId, body) }, { status: 201 });
    return NextResponse.json({ goal: await auth.repo.createGoal(auth.userId, body) }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid goal/habit input' }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const body = await req.json();
  if (body.kind === 'habit_checkin' && body.habitId) {
    const habit = await auth.repo.logHabitForDate(auth.userId, body.habitId, body.log_date);
    return NextResponse.json({ habit });
  }
  if (body.goalId && typeof body.current_value === 'number') {
    const goal = await auth.repo.updateGoalProgress(auth.userId, body.goalId, body.current_value);
    return NextResponse.json({ goal });
  }
  return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });
}
