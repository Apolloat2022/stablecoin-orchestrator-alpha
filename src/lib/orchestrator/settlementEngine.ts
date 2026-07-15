import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import type {
  InitiateTransactionInput,
  Transaction,
  SettlementStatus,
} from '../types/transaction';
import { runAmlCheck } from './amlAgent';
import { assertTransition } from './stateMachine';
import { getTransaction, listTransactions, saveTransaction } from './transactionStore';
import { appendAuditTrace } from '../audit/auditWriter';

// Simulated network/settlement latency so the dashboard shows a believable
// mint/burn flow instead of instant state jumps.
const AML_CHECK_DELAY_MS = 1800;
const SETTLEMENT_DELAY_MS = 2200;

function generateTxHash(id: string): string {
  const nonce = crypto.randomBytes(8).toString('hex');
  return '0x' + crypto.createHash('sha256').update(`${id}:${nonce}`).digest('hex');
}

function emptyAmlCheckResult(): Transaction['amlCheckResult'] {
  return { result: null, rulesTriggered: [], checkedAt: null, reviewedBy: null, reviewNote: null };
}

async function transitionStatus(
  tx: Transaction,
  newStatus: SettlementStatus
): Promise<Transaction> {
  assertTransition(tx.status, newStatus);
  return { ...tx, status: newStatus };
}

export async function initiateTransaction(input: InitiateTransactionInput): Promise<Transaction> {
  const id = randomUUID();
  const now = new Date().toISOString();

  const transaction: Transaction = {
    id,
    txHash: generateTxHash(id),
    direction: input.direction,
    status: 'INITIATED',
    originatingEntity: input.originatingEntity,
    counterparty: input.counterparty,
    fiatAmount: input.fiatAmount,
    fiatCurrency: input.fiatCurrency,
    stablecoinAmount: input.stablecoinAmount,
    stablecoinSymbol: input.stablecoinSymbol,
    amlRiskScore: null,
    amlCheckResult: emptyAmlCheckResult(),
    initiatedAt: now,
    amlValidatedAt: null,
    settlementTimestamp: null,
  };

  await saveTransaction(transaction);

  await appendAuditTrace({
    txId: transaction.id,
    txHash: transaction.txHash,
    event: 'TX_INITIATED',
    previousStatus: null,
    newStatus: 'INITIATED',
    amlSnapshot: { score: null, result: null, rulesTriggered: [] },
    actor: 'system:orchestrator',
  });

  scheduleAmlCheck(transaction.id);

  return transaction;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Uses Next.js's after() rather than a bare setTimeout so Vercel keeps the
// serverless invocation alive until this completes (via waitUntil under
// the hood), instead of racing an unguaranteed background timer against
// the platform potentially freezing the function right after the response
// is sent.
function scheduleAmlCheck(txId: string): void {
  after(async () => {
    await delay(AML_CHECK_DELAY_MS);
    try {
      await runAmlCheckForTransaction(txId);
    } catch (err) {
      console.error(`AML check failed for transaction ${txId}:`, err);
    }
  });
}

function scheduleSettlement(txId: string): void {
  after(async () => {
    await delay(SETTLEMENT_DELAY_MS);
    try {
      await settleTransaction(txId);
    } catch (err) {
      console.error(`Settlement failed for transaction ${txId}:`, err);
    }
  });
}

export async function runAmlCheckForTransaction(txId: string): Promise<Transaction> {
  const tx = await getTransaction(txId);
  if (!tx) throw new Error(`Transaction not found: ${txId}`);
  if (tx.status !== 'INITIATED') return tx;

  const allTransactions = await listTransactions();
  const priorTransactions = allTransactions.filter((t) => t.id !== txId);
  const outcome = runAmlCheck(tx, priorTransactions);

  const newStatus: SettlementStatus = outcome.result === 'FLAG' ? 'FLAGGED' : 'AML_VALIDATED';
  const checkedAt = new Date().toISOString();

  const updated = await transitionStatus(tx, newStatus);
  updated.amlRiskScore = outcome.score;
  updated.amlCheckResult = {
    result: outcome.result,
    rulesTriggered: outcome.rulesTriggered,
    checkedAt,
    reviewedBy: null,
    reviewNote: null,
  };
  if (newStatus === 'AML_VALIDATED') {
    updated.amlValidatedAt = checkedAt;
  }

  await saveTransaction(updated);

  const amlSnapshot = {
    score: outcome.score,
    result: outcome.result,
    rulesTriggered: outcome.rulesTriggered,
  };

  await appendAuditTrace({
    txId: updated.id,
    txHash: updated.txHash,
    event: 'AML_CHECK_COMPLETED',
    previousStatus: 'INITIATED',
    newStatus,
    amlSnapshot,
    actor: 'agent:aml-engine',
  });

  if (newStatus === 'FLAGGED') {
    await appendAuditTrace({
      txId: updated.id,
      txHash: updated.txHash,
      event: 'TX_FLAGGED',
      previousStatus: 'INITIATED',
      newStatus: 'FLAGGED',
      amlSnapshot,
      actor: 'agent:aml-engine',
    });
  } else {
    scheduleSettlement(updated.id);
  }

  return updated;
}

export async function settleTransaction(txId: string): Promise<Transaction> {
  const tx = await getTransaction(txId);
  if (!tx) throw new Error(`Transaction not found: ${txId}`);

  const settlementTimestamp = new Date().toISOString();
  const updated = await transitionStatus(tx, 'SETTLED');
  updated.settlementTimestamp = settlementTimestamp;

  await saveTransaction(updated);

  await appendAuditTrace({
    txId: updated.id,
    txHash: updated.txHash,
    event: 'TX_SETTLED',
    previousStatus: tx.status,
    newStatus: 'SETTLED',
    amlSnapshot: {
      score: updated.amlRiskScore,
      result: updated.amlCheckResult.result,
      rulesTriggered: updated.amlCheckResult.rulesTriggered,
    },
    actor: 'system:orchestrator',
  });

  return updated;
}

export type ExceptionDecision = 'APPROVE' | 'REJECT';

export async function resolveException(
  txId: string,
  decision: ExceptionDecision,
  reviewerId: string,
  note?: string
): Promise<Transaction> {
  const tx = await getTransaction(txId);
  if (!tx) throw new Error(`Transaction not found: ${txId}`);

  const newStatus: SettlementStatus = decision === 'APPROVE' ? 'AML_VALIDATED' : 'REJECTED';
  const updated = await transitionStatus(tx, newStatus);
  updated.amlCheckResult = {
    ...updated.amlCheckResult,
    reviewedBy: reviewerId,
    reviewNote: note ?? null,
  };
  if (newStatus === 'AML_VALIDATED') {
    updated.amlValidatedAt = new Date().toISOString();
  }

  await saveTransaction(updated);

  await appendAuditTrace({
    txId: updated.id,
    txHash: updated.txHash,
    event: 'EXCEPTION_RESOLVED',
    previousStatus: 'FLAGGED',
    newStatus,
    amlSnapshot: {
      score: updated.amlRiskScore,
      result: updated.amlCheckResult.result,
      rulesTriggered: updated.amlCheckResult.rulesTriggered,
    },
    actor: `user:${reviewerId}`,
  });

  if (newStatus === 'AML_VALIDATED') {
    scheduleSettlement(updated.id);
  } else {
    await appendAuditTrace({
      txId: updated.id,
      txHash: updated.txHash,
      event: 'TX_REJECTED',
      previousStatus: 'FLAGGED',
      newStatus: 'REJECTED',
      amlSnapshot: {
        score: updated.amlRiskScore,
        result: updated.amlCheckResult.result,
        rulesTriggered: updated.amlCheckResult.rulesTriggered,
      },
      actor: `user:${reviewerId}`,
    });
  }

  return updated;
}
