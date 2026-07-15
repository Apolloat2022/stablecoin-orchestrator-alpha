import type { AppendTraceInput, AuditTrace, ChainIntegrityResult } from '../types/audit';
import { isKvConfigured } from '../kv/client';
import { verifyChainFromTraces } from './chainVerify';
import * as fileBackend from './auditWriter.file';
import * as kvBackend from './auditWriter.kv';

function backend() {
  return isKvConfigured() ? kvBackend : fileBackend;
}

export function appendAuditTrace(input: AppendTraceInput): Promise<AuditTrace> {
  return backend().appendAuditTrace(input);
}

export function readAllTraces(): Promise<AuditTrace[]> {
  return backend().readAllTraces();
}

export async function verifyChain(): Promise<ChainIntegrityResult> {
  const traces = await readAllTraces();
  return verifyChainFromTraces(traces);
}

export function resetChainStateCache(): void {
  backend().resetChainStateCache();
}

export function wipeAuditLog(): Promise<void> {
  return backend().wipeAuditLog();
}
