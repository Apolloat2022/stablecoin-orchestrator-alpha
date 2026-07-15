import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AppendTraceInput, AuditTrace } from '../types/audit';
import { GENESIS_HASH, hashTrace } from './hashTrace';

const AUDIT_LOG_PATH = path.join(process.cwd(), 'data', 'audit-log.jsonl');

interface ChainState {
  sequence: number;
  previousTraceHash: string;
}

let chainState: ChainState | null = null;
// Serializes all appends through a single promise chain so the sequence
// counter and hash chain stay gap-free under concurrent requests within
// this process. (A long-running Node process — local dev or the Docker
// container — is the deployment target for this backend; see
// auditWriter.kv.ts for the serverless-compatible alternative.)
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

export function resetChainStateCache(): void {
  chainState = null;
}

export async function wipeAuditLog(): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(AUDIT_LOG_PATH, '', 'utf-8');
  chainState = null;
}
