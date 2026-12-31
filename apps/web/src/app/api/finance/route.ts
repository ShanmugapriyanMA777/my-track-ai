import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(await auth.repo.getFinanceOverview(auth.userId));
}

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    if (body.kind === 'budget') return NextResponse.json({ budget: await auth.repo.upsertBudget(auth.userId, body) }, { status: 201 });
    if (body.kind === 'savings_goal') return NextResponse.json({ id: await auth.repo.createSavingsGoal(auth.userId, body) }, { status: 201 });
    if (body.kind === 'subscription') return NextResponse.json({ id: await auth.repo.createSubscription(auth.userId, body) }, { status: 201 });
    return NextResponse.json({ transaction: await auth.repo.createTransaction(auth.userId, body) }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid finance input' }, { status: 400 });
  }
}
