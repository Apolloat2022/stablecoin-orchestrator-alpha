'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ChainIntegrityResult } from '@/lib/types/audit';
import { GlassPanel } from '@/components/ui/GlassPanel';

export function ChainIntegrityBadge() {
  const [result, setResult] = useState<ChainIntegrityResult | null>(null);
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    const res = await fetch('/api/audit/verify', { cache: 'no-store' });
    if (res.ok) {
      setResult(await res.json());
    }
    setChecking(false);
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const status = result?.status;
  const styles =
    status === 'VALID'
      ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
      : status === 'TAMPERED'
        ? 'border-rose-400/30 bg-rose-500/10 text-rose-300'
        : 'border-slate-400/20 bg-slate-500/10 text-slate-400';

  return (
    <GlassPanel className={`flex items-center justify-between gap-4 px-5 py-4 ${styles}`}>
      <div className="flex items-center gap-3">
        <span className={`h-2.5 w-2.5 rounded-full bg-current ${checking ? 'animate-pulse' : ''}`} />
        <div>
          <p className="text-sm font-semibold">
            Ledger Integrity: {status ?? (checking ? 'Checking…' : 'Unknown')}
          </p>
          {result && (
            <p className="mt-0.5 text-xs text-slate-500">
              {result.totalTraces} audit traces verified via SHA-256 hash chain
              {result.status === 'TAMPERED' &&
                ` — break detected at sequence #${result.brokenAtSequence}: ${result.brokenReason}`}
            </p>
          )}
        </div>
      </div>
      <button
        onClick={check}
        disabled={checking}
        className="rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5 disabled:opacity-50"
      >
        Re-verify Chain
      </button>
    </GlassPanel>
  );
}
