import { NextRequest, NextResponse } from 'next/server';
import { searchTraces } from '@/lib/audit/auditStore';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const traces = await searchTraces({
    txId: searchParams.get('txId') ?? undefined,
    event: searchParams.get('event') ?? undefined,
    actor: searchParams.get('actor') ?? undefined,
    from: searchParams.get('from') ?? undefined,
    to: searchParams.get('to') ?? undefined,
    keyword: searchParams.get('keyword') ?? undefined,
  });
  return NextResponse.json({ traces });
}
