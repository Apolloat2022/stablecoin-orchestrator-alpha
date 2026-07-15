import { NextRequest, NextResponse } from 'next/server';
import { listTransactions } from '@/lib/orchestrator/transactionStore';
import { initiateTransaction } from '@/lib/orchestrator/settlementEngine';
import { validateInitiateInput } from '@/lib/orchestrator/validation';

export async function GET() {
  const transactions = await listTransactions();
  const sorted = [...transactions].sort(
    (a, b) => new Date(b.initiatedAt).getTime() - new Date(a.initiatedAt).getTime()
  );
  return NextResponse.json({ transactions: sorted });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const result = validateInitiateInput(body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const transaction = await initiateTransaction(result.value);
  return NextResponse.json({ transaction }, { status: 201 });
}
