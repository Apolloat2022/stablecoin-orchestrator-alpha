import { randomUUID } from 'node:crypto';
import type { AppendTraceInput, AuditTrace } from '../types/audit';
import { GENESIS_HASH, hashTrace } from './hashTrace';
import { getRedisClient } from '../kv/client';

const AUDIT_LOG_KEY = 'orchestrator:audit-log';
const AUDIT_SEQ_KEY = 'orchestrator:audit-seq';

function parseTrace(raw: unknown): AuditTrace {
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as AuditTrace;
}

/**
 * Redis gives us an atomic sequence counter (INCR) and atomic append
 * (RPUSH), which covers the common case. There remains a narrow race
 * window between INCR and the read-latest-hash-then-RPUSH below under
 * truly concurrent writers — the same class of limitation the file
 * backend has across multiple processes. Acceptable for a demo-scale
 * single-reviewer workload; a production ledger would serialize this
 * through a transaction or a dedicated sequencing service.
 */
export async function appendAuditTrace(input: AppendTraceInput): Promise<AuditTrace> {
  const redis = getRedisClient();
  const sequence = await redis.incr(AUDIT_SEQ_KEY);

  let previousTraceHash = GENESIS_HASH;
  if (sequence > 1) {
    const lastRaw = await redis.lindex(AUDIT_LOG_KEY, -1);
    if (lastRaw) {
      previousTraceHash = parseTrace(lastRaw).traceHash;
    }
  }

  const timestamp = new Date().toISOString();
  const base: Omit<AuditTrace, 'traceHash'> = {
    traceId: randomUUID(),
    sequence,
    timestamp,
    txId: input.txId,
    txHash: input.txHash,
    event: input.event,
    previousStatus: input.previousStatus,
    newStatus: input.newStatus,
    amlSnapshot: input.amlSnapshot,
    actor: input.actor,
    previousTraceHash,
  };

  const traceHash = hashTrace(base);
  const trace: AuditTrace = { ...base, traceHash };

  await redis.rpush(AUDIT_LOG_KEY, JSON.stringify(trace));
  return trace;
}

export async function readAllTraces(): Promise<AuditTrace[]> {
  const redis = getRedisClient();
  const raw = await redis.lrange(AUDIT_LOG_KEY, 0, -1);
  return raw.map(parseTrace);
}

export function resetChainStateCache(): void {
  // No in-memory cache in the KV backend — every read/write goes to
  // Redis directly, so there's nothing to invalidate.
}

export async function wipeAuditLog(): Promise<void> {
  const redis = getRedisClient();
  await redis.del(AUDIT_LOG_KEY, AUDIT_SEQ_KEY);
}
