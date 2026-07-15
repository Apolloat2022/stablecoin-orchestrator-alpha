import type { Transaction } from '../types/transaction';

export const FLAG_THRESHOLD = 70;

// Mock watchlist — fictional-for-demo jurisdiction codes standing in for a
// real sanctions list feed.
const WATCHLISTED_JURISDICTIONS = new Set(['KP', 'IR', 'SY', 'CU']);
const LARGE_TRANSACTION_THRESHOLD_CENTS = 100_000_000; // $1,000,000.00
const VELOCITY_WINDOW_MS = 24 * 60 * 60 * 1000;
const VELOCITY_LIMIT_COUNT = 3;

export interface AmlRuleHit {
  rule: string;
  points: number;
}

export interface AmlCheckOutcome {
  score: number;
  result: 'PASS' | 'FLAG';
  rulesTriggered: string[];
}

function isRoundAmount(amountCents: number): boolean {
  // Whole-dollar amounts >= $10,000 that are also round to the nearest
  // $10,000 — a classic structuring heuristic.
  return amountCents >= 1_000_000 && amountCents % 1_000_000 === 0;
}

/**
 * Scores a candidate transaction against prior transactions (for velocity
 * and new-counterparty checks). Pure function — no I/O — so it's easy to
 * unit test independently of the persistence layer.
 */
export function runAmlCheck(
  candidate: Pick<Transaction, 'fiatAmount' | 'originatingEntity' | 'counterparty' | 'initiatedAt'>,
  priorTransactions: Transaction[]
): AmlCheckOutcome {
  const hits: AmlRuleHit[] = [];

  if (
    WATCHLISTED_JURISDICTIONS.has(candidate.originatingEntity.jurisdiction) ||
    WATCHLISTED_JURISDICTIONS.has(candidate.counterparty.jurisdiction)
  ) {
    hits.push({ rule: 'SANCTIONS_JURISDICTION', points: 50 });
  }

  if (candidate.fiatAmount > LARGE_TRANSACTION_THRESHOLD_CENTS) {
    hits.push({ rule: 'LARGE_TRANSACTION', points: 25 });
  }

  const candidateTime = new Date(candidate.initiatedAt).getTime();
  const recentFromSameEntity = priorTransactions.filter((tx) => {
    if (tx.originatingEntity.accountRef !== candidate.originatingEntity.accountRef) return false;
    const delta = candidateTime - new Date(tx.initiatedAt).getTime();
    return delta >= 0 && delta <= VELOCITY_WINDOW_MS;
  });
  if (recentFromSameEntity.length > VELOCITY_LIMIT_COUNT) {
    hits.push({ rule: 'VELOCITY_LIMIT', points: 20 });
  }

  const counterpartySeenBefore = priorTransactions.some(
    (tx) => tx.counterparty.walletAddress === candidate.counterparty.walletAddress
  );
  if (!counterpartySeenBefore) {
    hits.push({ rule: 'NEW_COUNTERPARTY', points: 10 });
  }

  if (isRoundAmount(candidate.fiatAmount)) {
    hits.push({ rule: 'ROUND_AMOUNT', points: 10 });
  }

  const score = Math.min(100, hits.reduce((sum, hit) => sum + hit.points, 0));

  return {
    score,
    result: score >= FLAG_THRESHOLD ? 'FLAG' : 'PASS',
    rulesTriggered: hits.map((hit) => hit.rule),
  };
}
