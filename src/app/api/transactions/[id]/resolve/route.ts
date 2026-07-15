import { NextResponse } from 'next/server';
import { resolveException, type ExceptionDecision } from '@/lib/orchestrator/settlementEngine';
import { IllegalTransitionError } from '@/lib/orchestrator/stateMachine';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const decision = (body as { decision?: unknown } | null)?.decision;
  const reviewerId = (body as { reviewerId?: unknown } | null)?.reviewerId;
  const note = (body as { note?: unknown } | null)?.note;

  if (decision !== 'APPROVE' && decision !== 'REJECT') {
    return NextResponse.json({ error: 'decision must be APPROVE or REJECT' }, { status: 400 });
  }
  if (typeof reviewerId !== 'string' || reviewerId.trim().length === 0) {
    return NextResponse.json({ error: 'reviewerId is required' }, { status: 400 });
  }
  if (note !== undefined && typeof note !== 'string') {
    return NextResponse.json({ error: 'note must be a string' }, { status: 400 });
  }

  try {
    const transaction = await resolveException(
      id,
      decision as ExceptionDecision,
      reviewerId,
      note as string | undefined
    );
    return NextResponse.json({ transaction });
  } catch (err) {
    if (err instanceof IllegalTransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof Error && err.message.startsWith('Transaction not found')) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}
