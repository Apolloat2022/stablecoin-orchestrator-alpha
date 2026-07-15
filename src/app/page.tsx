'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Transaction } from '@/lib/types/transaction';
import { MetricsRow } from '@/components/dashboard/MetricsRow';
import { SettlementTable } from '@/components/dashboard/SettlementTable';
import { InitiateTransactionForm } from '@/components/dashboard/InitiateTransactionForm';

const POLL_INTERVAL_MS = 2000;

export default function DashboardPage() {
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

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Treasury Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time fiat ⇄ stablecoin settlement status across all counterparties.
          </p>
        </div>
        <InitiateTransactionForm onInitiated={refresh} />
      </div>

      <MetricsRow transactions={transactions} />

      {loading ? (
        <p className="text-sm text-slate-500">Loading settlement ledger…</p>
      ) : (
        <SettlementTable transactions={transactions} />
      )}
    </div>
  );
}
