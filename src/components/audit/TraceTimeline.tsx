'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AuditTrace } from '@/lib/types/audit';
import { formatDateTime, shortHash } from '@/lib/format';
import { GlassPanel } from '@/components/ui/GlassPanel';

const EVENT_STYLES: Record<string, string> = {
  TX_INITIATED: 'text-slate-300',
  AML_CHECK_COMPLETED: 'text-sky-300',
  TX_FLAGGED: 'text-amber-300',
  EXCEPTION_RESOLVED: 'text-indigo-300',
  TX_SETTLED: 'text-emerald-300',
  TX_REJECTED: 'text-rose-300',
  AUDIT_EXPORTED: 'text-slate-400',
};

const POLL_INTERVAL_MS = 3000;

export function TraceTimeline() {
  const [traces, setTraces] = useState<AuditTrace[]>([]);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (search: string) => {
    const url = search ? `/api/audit?keyword=${encodeURIComponent(search)}` : '/api/audit';
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setTraces([...data.traces].reverse());
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh(keyword);
    const interval = setInterval(() => refresh(keyword), POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [keyword, refresh]);

  return (
    <GlassPanel className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-200">Audit Trace Log</h2>
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Search by tx hash, event, actor…"
          className="w-72 rounded-md border border-white/10 bg-black/20 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
        />
      </div>

      <div className="max-h-[560px] overflow-y-auto">
        {loading ? (
          <p className="px-5 py-6 text-sm text-slate-500">Loading trace log…</p>
        ) : traces.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">No traces match this search.</p>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-xs">
            <thead className="sticky top-0 bg-[#0f1a2e]">
              <tr className="border-b border-white/10 text-left uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2 font-medium">Seq</th>
                <th className="px-4 py-2 font-medium">Timestamp</th>
                <th className="px-4 py-2 font-medium">Event</th>
                <th className="px-4 py-2 font-medium">Transition</th>
                <th className="px-4 py-2 font-medium">AML</th>
                <th className="px-4 py-2 font-medium">Actor</th>
                <th className="px-4 py-2 font-medium">Trace Hash</th>
              </tr>
            </thead>
            <tbody>
              {traces.map((t) => (
                <tr key={t.traceId} className="border-b border-white/5 hover:bg-white/[0.02]">
                  <td className="px-4 py-2 tabular-nums text-slate-500">{t.sequence}</td>
                  <td className="px-4 py-2 text-slate-500">{formatDateTime(t.timestamp)}</td>
                  <td className={`px-4 py-2 font-medium ${EVENT_STYLES[t.event] ?? 'text-slate-300'}`}>
                    {t.event}
                  </td>
                  <td className="px-4 py-2 text-slate-400">
                    {t.previousStatus ?? '—'} → {t.newStatus ?? '—'}
                  </td>
                  <td className="px-4 py-2 tabular-nums text-slate-400">
                    {t.amlSnapshot.score === null ? '—' : t.amlSnapshot.score}
                  </td>
                  <td className="px-4 py-2 text-slate-400">{t.actor}</td>
                  <td className="px-4 py-2 font-mono text-slate-600">{shortHash(t.traceHash, 14)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </GlassPanel>
  );
}
