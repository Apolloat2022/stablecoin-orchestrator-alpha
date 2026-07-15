'use client';

import { Fragment, useState } from 'react';
import type { Transaction } from '@/lib/types/transaction';
import { formatCents, formatDateTime, formatStablecoin, shortHash } from '@/lib/format';
import { StatusBadge } from './StatusBadge';
import { GlassPanel } from '@/components/ui/GlassPanel';

export function SettlementTable({ transactions }: { transactions: Transaction[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (transactions.length === 0) {
    return (
      <GlassPanel className="px-6 py-10 text-center text-sm text-slate-500">
        No settlements yet. Initiate a transaction above to see it flow through the pipeline.
      </GlassPanel>
    );
  }

  return (
    <GlassPanel className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3 font-medium">Tx Hash</th>
              <th className="px-4 py-3 font-medium">Direction</th>
              <th className="px-4 py-3 font-medium">Originator</th>
              <th className="px-4 py-3 font-medium">Counterparty</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Initiated</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => {
              const isExpanded = expandedId === tx.id;
              return (
                <Fragment key={tx.id}>
                  <tr
                    onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                    className="cursor-pointer border-b border-white/5 transition-colors hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-400">
                      {shortHash(tx.txHash, 14)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          tx.direction === 'MINT' ? 'text-sky-300' : 'text-indigo-300'
                        }
                      >
                        {tx.direction}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-200">{tx.originatingEntity.name}</td>
                    <td className="px-4 py-3 text-slate-200">{tx.counterparty.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-200">
                      {formatCents(tx.fiatAmount, tx.fiatCurrency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(tx.initiatedAt)}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="border-b border-white/5 bg-black/20">
                      <td colSpan={7} className="px-4 py-4">
                        <div className="grid grid-cols-2 gap-x-8 gap-y-3 text-xs sm:grid-cols-4">
                          <Detail label="Originating Entity">
                            {tx.originatingEntity.name} ({tx.originatingEntity.jurisdiction})
                            <br />
                            LEI {tx.originatingEntity.lei} · {tx.originatingEntity.accountRef}
                          </Detail>
                          <Detail label="Counterparty">
                            {tx.counterparty.name} ({tx.counterparty.jurisdiction})
                            <br />
                            LEI {tx.counterparty.lei}
                            <br />
                            <span className="font-mono">{shortHash(tx.counterparty.walletAddress, 16)}</span>
                          </Detail>
                          <Detail label="Stablecoin Leg">
                            {formatStablecoin(tx.stablecoinAmount, tx.stablecoinSymbol)}
                          </Detail>
                          <Detail label="AML Risk Score">
                            {tx.amlRiskScore === null ? 'Pending' : `${tx.amlRiskScore} / 100`}
                            {tx.amlCheckResult.rulesTriggered.length > 0 && (
                              <>
                                <br />
                                <span className="text-amber-300">
                                  {tx.amlCheckResult.rulesTriggered.join(', ')}
                                </span>
                              </>
                            )}
                          </Detail>
                          <Detail label="Initiated At">{formatDateTime(tx.initiatedAt)}</Detail>
                          <Detail label="AML Validated At">{formatDateTime(tx.amlValidatedAt)}</Detail>
                          <Detail label="Settlement Timestamp">
                            {formatDateTime(tx.settlementTimestamp)}
                          </Detail>
                          <Detail label="Transaction Hash">
                            <span className="font-mono">{tx.txHash}</span>
                          </Detail>
                          {tx.amlCheckResult.reviewedBy && (
                            <Detail label="Reviewed By">
                              {tx.amlCheckResult.reviewedBy}
                              {tx.amlCheckResult.reviewNote && (
                                <>
                                  <br />
                                  <span className="text-slate-400">{tx.amlCheckResult.reviewNote}</span>
                                </>
                              )}
                            </Detail>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </GlassPanel>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-slate-300">{children}</p>
    </div>
  );
}
