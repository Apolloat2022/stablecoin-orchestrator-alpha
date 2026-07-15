'use client';

import { useState } from 'react';
import type { Transaction } from '@/lib/types/transaction';
import { formatCents, formatDateTime } from '@/lib/format';
import { GlassPanel } from '@/components/ui/GlassPanel';
import { ResolveModal } from './ResolveModal';
import type { ExceptionDecision } from '@/lib/orchestrator/settlementEngine';

export function ExceptionCard({
  transaction,
  onResolved,
}: {
  transaction: Transaction;
  onResolved: () => void;
}) {
  const [pendingDecision, setPendingDecision] = useState<ExceptionDecision | null>(null);

  return (
    <GlassPanel className="border-amber-400/20 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-slate-100">
            {transaction.originatingEntity.name}{' '}
            <span className="text-slate-500">→</span> {transaction.counterparty.name}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {transaction.direction} · {formatCents(transaction.fiatAmount, transaction.fiatCurrency)} ·
            initiated {formatDateTime(transaction.initiatedAt)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300 tabular-nums">
            Risk Score {transaction.amlRiskScore ?? '—'}
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {transaction.amlCheckResult.rulesTriggered.map((rule) => (
          <span
            key={rule}
            className="rounded border border-white/10 bg-black/20 px-2 py-0.5 text-[11px] font-medium text-slate-400"
          >
            {rule}
          </span>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-500">
        <p>
          Originator jurisdiction:{' '}
          <span className="text-slate-300">{transaction.originatingEntity.jurisdiction}</span>
        </p>
        <p>
          Counterparty jurisdiction:{' '}
          <span className="text-slate-300">{transaction.counterparty.jurisdiction}</span>
        </p>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button
          onClick={() => setPendingDecision('REJECT')}
          className="rounded-md border border-rose-400/30 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
        >
          Reject
        </button>
        <button
          onClick={() => setPendingDecision('APPROVE')}
          className="rounded-md border border-emerald-400/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10"
        >
          Approve
        </button>
      </div>

      {pendingDecision && (
        <ResolveModal
          transaction={transaction}
          decision={pendingDecision}
          onClose={() => setPendingDecision(null)}
          onResolved={onResolved}
        />
      )}
    </GlassPanel>
  );
}
