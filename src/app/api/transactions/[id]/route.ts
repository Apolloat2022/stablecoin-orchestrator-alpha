import { NextResponse } from 'next/server';
import { getTransaction } from '@/lib/orchestrator/transactionStore';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const transaction = await getTransaction(id);
  if (!transaction) {
    return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
  }
  return NextResponse.json({ transaction });
}
