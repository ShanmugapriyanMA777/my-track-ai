import { NextRequest, NextResponse } from 'next/server';
import { verifyHmacSha256Signature } from '@mytrack/api';

export async function POST(req: NextRequest) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || '';
  if (!secret) {
    return NextResponse.json({ error: 'GITHUB_WEBHOOK_SECRET is not configured' }, { status: 501 });
  }

  const rawBody = await req.text();
  const sig = req.headers.get('x-hub-signature-256');
  if (!verifyHmacSha256Signature(rawBody, sig, secret)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  const event = req.headers.get('x-github-event') || 'unknown';
  const delivery = req.headers.get('x-github-delivery') || '';
  return NextResponse.json({ ok: true, event, delivery });
}
