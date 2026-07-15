import type { SettlementStatus } from './transaction';

export type AuditEvent =
  | 'TX_INITIATED'
  | 'AML_CHECK_COMPLETED'
  | 'TX_FLAGGED'
  | 'EXCEPTION_RESOLVED'
  | 'TX_SETTLED'
  | 'TX_REJECTED'
  | 'AUDIT_EXPORTED';

export interface AmlSnapshot {
  score: number | null;
  result: string | null;
  rulesTriggered: string[];
}

export interface AuditTrace {
  traceId: string;
  sequence: number;
  timestamp: string;
  txId: string;
  txHash: string;
  event: AuditEvent;
  previousStatus: SettlementStatus | null;
  // Null for system-level events (e.g. AUDIT_EXPORTED) that aren't a
  // transaction status transition.
  newStatus: SettlementStatus | null;
  amlSnapshot: AmlSnapshot;
  actor: string;
  previousTraceHash: string;
  traceHash: string;
}

export interface AppendTraceInput {
  txId: string;
  txHash: string;
  event: AuditEvent;
  previousStatus: SettlementStatus | null;
  newStatus: SettlementStatus | null;
  amlSnapshot: AmlSnapshot;
  actor: string;
}

export type ChainIntegrityStatus = 'VALID' | 'TAMPERED' | 'EMPTY';

export interface ChainIntegrityResult {
  status: ChainIntegrityStatus;
  totalTraces: number;
  brokenAtSequence: number | null;
  brokenReason: string | null;
}
