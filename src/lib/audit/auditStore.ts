import type { AuditTrace } from '../types/audit';
import { readAllTraces } from './auditWriter';

/**
 * Retrieval layer shaped like a vector-store interface (search(query) =>
 * ranked records) but backed by the append-only JSONL log directly. Keeps
 * the RAG framing honest without pulling in embedding infrastructure for
 * a demo-scale dataset.
 */
export interface AuditSearchQuery {
  txId?: string;
  event?: string;
  actor?: string;
  from?: string;
  to?: string;
  keyword?: string;
}

export async function searchTraces(query: AuditSearchQuery = {}): Promise<AuditTrace[]> {
  const all = await readAllTraces();
  return all
    .filter((trace) => {
      if (query.txId && trace.txId !== query.txId) return false;
      if (query.event && trace.event !== query.event) return false;
      if (query.actor && trace.actor !== query.actor) return false;
      if (query.from && trace.timestamp < query.from) return false;
      if (query.to && trace.timestamp > query.to) return false;
      if (query.keyword) {
        const haystack = JSON.stringify(trace).toLowerCase();
        if (!haystack.includes(query.keyword.toLowerCase())) return false;
      }
      return true;
    })
    .sort((a, b) => a.sequence - b.sequence);
}

export async function getTracesForTransaction(txId: string): Promise<AuditTrace[]> {
  return searchTraces({ txId });
}
