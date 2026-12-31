import { NextRequest, NextResponse } from 'next/server';
import { verifyHmacSha256Signature } from '@mytrack/api';

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode');
  const token = req.nextUrl.searchParams.get('hub.verify_token');
  const challenge = req.nextUrl.searchParams.get('hub.challenge');
  if (mode === 'subscribe' && token && token === process.env.META_WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(challenge || '', { status: 200 });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

export async function POST(req: NextRequest) {
  const secret = process.env.META_APP_SECRET || '';
  if (!secret) {
    return NextResponse.json({ error: 'META_APP_SECRET is not configured' }, { status: 501 });
  }

  const rawBody = await req.text();
  const sig = req.headers.get('x-hub-signature-256');
  if (!verifyHmacSha256Signature(rawBody, sig, secret)) {
    return NextResponse.json({ error: 'Invalid Meta signature' }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
