import { NextRequest, NextResponse } from 'next/server';
import {
  generateDeterministicGoalSummary,
  generateDeterministicPitchTemplate,
  generateDeterministicStudySummary,
  getUserDateKey,
  suggestDailyScheduleBlocks,
} from '@mytrack/business-logic';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const mode = req.nextUrl.searchParams.get('mode') || 'suite';
  const profile = await auth.repo.getProfile(auth.userId);
  const tz = profile?.timezone || 'Asia/Kolkata';

  if (mode === 'daily_plan') {
    const dateKey = req.nextUrl.searchParams.get('date') || getUserDateKey(new Date(), tz);
    const blocks = suggestDailyScheduleBlocks({
      tasks: await auth.repo.listTasks(auth.userId),
      dateKey,
      timezone: tz,
      startHour: 9,
      endHour: 21,
    });
    return NextResponse.json({ dateKey, timezone: tz, blocks });
  }

  if (mode === 'study_summary') {
    const edu = await auth.repo.getEducationOverview(auth.userId);
    return NextResponse.json({
      summary: generateDeterministicStudySummary({
        subjects: edu.subjects,
        studySessions: edu.studySessions,
        examinations: edu.examinations,
        timezone: tz,
      }),
    });
  }

  if (mode === 'goal_summary') {
    const gh = await auth.repo.getGoalsAndHabits(auth.userId);
    return NextResponse.json({
      summary: generateDeterministicGoalSummary({
        goals: gh.goals,
        habits: gh.habits,
      }),
    });
  }

  if (mode === 'hackathon_pitch') {
    const hackathonId = req.nextUrl.searchParams.get('hackathonId');
    const hack = hackathonId ? await auth.repo.getHackathonById(auth.userId, hackathonId) : null;
    if (!hack) return NextResponse.json({ error: 'Hackathon not found' }, { status: 404 });
    return NextResponse.json({ template: generateDeterministicPitchTemplate(hack) });
  }

  const result = await auth.repo.runRuleBasedAutomation(auth.userId);
  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const result = await auth.repo.runRuleBasedAutomation(auth.userId);
  return NextResponse.json(result);
}
