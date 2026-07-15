import type { AuditTrace, ChainIntegrityResult } from '../types/audit';
import { GENESIS_HASH, hashTrace } from './hashTrace';

/**
 * Pure verification walk shared by every storage backend — takes whatever
 * `readAllTraces()` returned and re-derives the chain, so file-based and
 * KV-based backends can never drift in what counts as tampering.
 */
export function verifyChainFromTraces(traces: AuditTrace[]): ChainIntegrityResult {
  if (traces.length === 0) {
    return { status: 'EMPTY', totalTraces: 0, brokenAtSequence: null, brokenReason: null };
  }

  let expectedPrevious = GENESIS_HASH;
  let expectedSequence = 1;

  for (const trace of traces) {
    if (trace.sequence !== expectedSequence) {
      return {
        status: 'TAMPERED',
        totalTraces: traces.length,
        brokenAtSequence: trace.sequence,
        brokenReason: `Sequence gap: expected ${expectedSequence}, found ${trace.sequence}`,
      };
    }
    if (trace.previousTraceHash !== expectedPrevious) {
      return {
        status: 'TAMPERED',
        totalTraces: traces.length,
        brokenAtSequence: trace.sequence,
        brokenReason: 'previousTraceHash does not match the prior record’s hash',
      };
    }
    const { traceHash, ...rest } = trace;
    const recomputed = hashTrace(rest);
    if (recomputed !== traceHash) {
      return {
        status: 'TAMPERED',
        totalTraces: traces.length,
        brokenAtSequence: trace.sequence,
        brokenReason: 'traceHash does not match recomputed hash of record contents',
      };
    }
    expectedPrevious = traceHash;
    expectedSequence += 1;
  }

  return { status: 'VALID', totalTraces: traces.length, brokenAtSequence: null, brokenReason: null };
}
