import type { SettlementStatus } from '@/lib/types/transaction';

const STYLES: Record<SettlementStatus, string> = {
  INITIATED: 'bg-slate-500/15 text-slate-300 border-slate-400/25',
  AML_VALIDATED: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
  FLAGGED: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
  SETTLED: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  REJECTED: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
};

const LABELS: Record<SettlementStatus, string> = {
  INITIATED: 'Initiated',
  AML_VALIDATED: 'AML Validated',
  FLAGGED: 'Flagged',
  SETTLED: 'Settled',
  REJECTED: 'Rejected',
};

export function StatusBadge({ status }: { status: SettlementStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[status]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {LABELS[status]}
    </span>
  );
}
