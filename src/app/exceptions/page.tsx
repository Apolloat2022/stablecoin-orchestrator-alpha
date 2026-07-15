'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Transaction } from '@/lib/types/transaction';
import { ExceptionCard } from '@/components/exceptions/ExceptionCard';
import { GlassPanel } from '@/components/ui/GlassPanel';
import { StatusBadge } from '@/components/dashboard/StatusBadge';
import { formatDateTime } from '@/lib/format';

const POLL_INTERVAL_MS = 2500;

export default function ExceptionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const res = await fetch('/api/transactions', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setTransactions(data.transactions);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refresh]);

  const pending = transactions.filter((t) => t.status === 'FLAGGED');
  const resolved = transactions.filter(
    (t) => t.amlCheckResult.reviewedBy && (t.status === 'AML_VALIDATED' || t.status === 'SETTLED' || t.status === 'REJECTED')
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-100">Exception Queue</h1>
        <p className="mt-1 text-sm text-slate-500">
          Transactions flagged by the AML agent (risk score ≥ 70) awaiting maker-checker review.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading exception queue…</p>
      ) : pending.length === 0 ? (
        <GlassPanel className="px-6 py-10 text-center text-sm text-slate-500">
          No open exceptions. Every flagged transaction has been reviewed.
        </GlassPanel>
      ) : (
        <div className="space-y-4">
          {pending.map((tx) => (
            <ExceptionCard key={tx.id} transaction={tx} onResolved={refresh} />
          ))}
        </div>
      )}

      {resolved.length > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-semibold text-slate-300">Recently Resolved</h2>
          <GlassPanel className="overflow-hidden">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-medium">Transaction</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                  <th className="px-4 py-3 font-medium">Reviewer</th>
                  <th className="px-4 py-3 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {resolved.map((tx) => (
                  <tr key={tx.id} className="border-b border-white/5">
                    <td className="px-4 py-3 text-slate-300">
                      {tx.originatingEntity.name} → {tx.counterparty.name}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {tx.amlCheckResult.reviewedBy}
                      <br />
                      <span className="text-slate-600">{formatDateTime(tx.amlValidatedAt)}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {tx.amlCheckResult.reviewNote}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassPanel>
        </div>
      )}
    </div>
  );
}
