import crypto from 'node:crypto';
import type { AuditTrace } from '../types/audit';
import { canonicalize } from './canonicalize';

export const GENESIS_HASH = crypto.createHash('sha256').update('GENESIS').digest('hex');

export function hashTrace(trace: Omit<AuditTrace, 'traceHash'>): string {
  return crypto.createHash('sha256').update(canonicalize(trace)).digest('hex');
}
