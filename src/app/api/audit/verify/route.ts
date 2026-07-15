import { NextResponse } from 'next/server';
import { verifyChain } from '@/lib/audit/auditWriter';

export async function GET() {
  const result = await verifyChain();
  return NextResponse.json(result);
}
