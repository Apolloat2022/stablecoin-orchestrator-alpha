import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import type { AuditEvent, AuditTrace, AmlSnapshot, ChainIntegrityResult } from '../types/audit';
import type { SettlementStatus } from '../types/transaction';
import { canonicalize } from './canonicalize';

const AUDIT_LOG_PATH = path.join(process.cwd(), 'data', 'audit-log.jsonl');
const GENESIS_HASH = crypto.createHash('sha256').update('GENESIS').digest('hex');

function hashTrace(trace: Omit<AuditTrace, 'traceHash'>): string {
  return crypto.createHash('sha256').update(canonicalize(trace)).digest('hex');
}

interface ChainState {
  sequence: number;
  previousTraceHash: string;
}

let chainState: ChainState | null = null;
// Serializes all appends through a single promise chain so the sequence
// counter and hash chain stay gap-free under concurrent requests.
let writeQueue: Promise<unknown> = Promise.resolve();

async function ensureDataDir() {
  await fs.mkdir(path.dirname(AUDIT_LOG_PATH), { recursive: true });
}

async function loadChainState(): Promise<ChainState> {
  if (chainState) return chainState;
  await ensureDataDir();
  try {
    const content = await fs.readFile(AUDIT_LOG_PATH, 'utf-8');
    const lines = content.split('\n').filter(Boolean);
    if (lines.length === 0) {
      chainState = { sequence: 0, previousTraceHash: GENESIS_HASH };
    } else {
      const last = JSON.parse(lines[lines.length - 1]) as AuditTrace;
      chainState = { sequence: last.sequence, previousTraceHash: last.traceHash };
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      chainState = { sequence: 0, previousTraceHash: GENESIS_HASH };
    } else {
      throw err;
    }
  }
  return chainState;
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

export function appendAuditTrace(input: AppendTraceInput): Promise<AuditTrace> {
  const result = writeQueue.then(async () => {
    const state = await loadChainState();
    const sequence = state.sequence + 1;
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
      previousTraceHash: state.previousTraceHash,
    };

    const traceHash = hashTrace(base);
    const trace: AuditTrace = { ...base, traceHash };

    await ensureDataDir();
    await fs.appendFile(AUDIT_LOG_PATH, JSON.stringify(trace) + '\n', 'utf-8');

    chainState = { sequence, previousTraceHash: traceHash };
    return trace;
  });

  // Swallow rejection in the chained queue itself so one failed append
  // doesn't permanently wedge the mutex for subsequent callers; the
  // caller's own awaited promise still rejects normally.
  writeQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

export async function readAllTraces(): Promise<AuditTrace[]> {
  await ensureDataDir();
  try {
    const content = await fs.readFile(AUDIT_LOG_PATH, 'utf-8');
    return content
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as AuditTrace);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

export async function verifyChain(): Promise<ChainIntegrityResult> {
  const traces = await readAllTraces();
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

export function resetChainStateCache() {
  chainState = null;
}
