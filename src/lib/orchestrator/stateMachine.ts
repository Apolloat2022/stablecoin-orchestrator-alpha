import type { SettlementStatus } from '../types/transaction';

const LEGAL_TRANSITIONS: Record<SettlementStatus, SettlementStatus[]> = {
  INITIATED: ['AML_VALIDATED', 'FLAGGED'],
  FLAGGED: ['AML_VALIDATED', 'REJECTED'],
  AML_VALIDATED: ['SETTLED'],
  SETTLED: [],
  REJECTED: [],
};

export class IllegalTransitionError extends Error {
  constructor(from: SettlementStatus, to: SettlementStatus) {
    super(`Illegal settlement transition: ${from} -> ${to}`);
    this.name = 'IllegalTransitionError';
  }
}

export function canTransition(from: SettlementStatus, to: SettlementStatus): boolean {
  return LEGAL_TRANSITIONS[from].includes(to);
}

export function assertTransition(from: SettlementStatus, to: SettlementStatus): void {
  if (!canTransition(from, to)) {
    throw new IllegalTransitionError(from, to);
  }
}
