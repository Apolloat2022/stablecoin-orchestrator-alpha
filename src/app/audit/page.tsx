import { ChainIntegrityBadge } from '@/components/audit/ChainIntegrityBadge';
import { ExportButton } from '@/components/audit/ExportButton';
import { TraceTimeline } from '@/components/audit/TraceTimeline';

export default function AuditPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">Audit Explorer</h1>
          <p className="mt-1 text-sm text-slate-500">
            Immutable, hash-chained trace of every settlement status change — SOX-aligned export
            for auditors.
          </p>
        </div>
        <ExportButton />
      </div>

      <ChainIntegrityBadge />

      <TraceTimeline />
    </div>
  );
}
