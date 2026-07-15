'use client';

import { useState, type FormEvent } from 'react';
import type { Transaction } from '@/lib/types/transaction';
import type { ExceptionDecision } from '@/lib/orchestrator/settlementEngine';

export function ResolveModal({
  transaction,
  decision,
  onClose,
  onResolved,
}: {
  transaction: Transaction;
  decision: ExceptionDecision;
  onClose: () => void;
  onResolved: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const reviewerId = String(form.get('reviewerId') ?? '').trim();
    const note = String(form.get('note') ?? '').trim();

    try {
      const res = await fetch(`/api/transactions/${transaction.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reviewerId, note }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed with status ${res.status}`);
      }
      onResolved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve exception');
    } finally {
      setSubmitting(false);
    }
  }

  const isApprove = decision === 'APPROVE';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#0f1a2e] p-6 shadow-2xl">
        <h3 className="text-sm font-semibold text-slate-100">
          {isApprove ? 'Clear Exception — Maker-Checker Approval' : 'Reject Transaction'}
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          {transaction.originatingEntity.name} → {transaction.counterparty.name} · Tx{' '}
          <span className="font-mono">{transaction.txHash.slice(0, 12)}…</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Reviewer ID
            </label>
            <input
              name="reviewerId"
              required
              placeholder="e.g. compliance.jdoe"
              className="w-full rounded-md border border-white/10 bg-black/20 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Note (recorded in audit trail)
            </label>
            <textarea
              name="note"
              rows={3}
              required
              placeholder={
                isApprove
                  ? 'Rationale for clearing this exception…'
                  : 'Rationale for rejecting this transaction…'
              }
              className="w-full rounded-md border border-white/10 bg-black/20 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
            />
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-sm text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-md px-4 py-1.5 text-sm font-medium text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 ${
                isApprove ? 'bg-emerald-400 hover:bg-emerald-300' : 'bg-rose-400 hover:bg-rose-300'
              }`}
            >
              {submitting ? 'Submitting…' : isApprove ? 'Approve & Continue Settlement' : 'Reject Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
