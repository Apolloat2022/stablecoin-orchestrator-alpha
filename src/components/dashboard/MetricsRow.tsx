import type { Transaction } from '@/lib/types/transaction';
import { formatCents } from '@/lib/format';
import { GlassPanel } from '@/components/ui/GlassPanel';

function Metric({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <GlassPanel className="flex-1 px-5 py-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${accent ?? 'text-slate-100'}`}>
        {value}
      </p>
    </GlassPanel>
  );
}

export function MetricsRow({ transactions }: { transactions: Transaction[] }) {
  const settledUsdCents = transactions
    .filter((t) => t.status === 'SETTLED' && t.fiatCurrency === 'USD')
    .reduce((sum, t) => sum + t.fiatAmount, 0);

  const pendingCount = transactions.filter(
    (t) => t.status === 'INITIATED' || t.status === 'AML_VALIDATED'
  ).length;
  const flaggedCount = transactions.filter((t) => t.status === 'FLAGGED').length;
  const settledCount = transactions.filter((t) => t.status === 'SETTLED').length;

  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <Metric label="Settled Volume (USD)" value={formatCents(settledUsdCents, 'USD')} />
      <Metric label="Pending Settlement" value={String(pendingCount)} />
      <Metric
        label="Exception Queue"
        value={String(flaggedCount)}
        accent={flaggedCount > 0 ? 'text-amber-300' : undefined}
      />
      <Metric label="Settled Transactions" value={String(settledCount)} accent="text-emerald-300" />
    </div>
  );
}
