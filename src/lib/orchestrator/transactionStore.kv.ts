import type { Transaction } from '../types/transaction';
import { getRedisClient } from '../kv/client';

const TRANSACTIONS_KEY = 'orchestrator:transactions';

async function loadAll(): Promise<Transaction[]> {
  const redis = getRedisClient();
  const raw = await redis.get(TRANSACTIONS_KEY);
  if (!raw) return [];
  return (typeof raw === 'string' ? JSON.parse(raw) : raw) as Transaction[];
}

export async function listTransactions(): Promise<Transaction[]> {
  return loadAll();
}

export async function getTransaction(id: string): Promise<Transaction | undefined> {
  const all = await loadAll();
  return all.find((tx) => tx.id === id);
}

/**
 * Read-modify-write against a single Redis key. Same "not a distributed
 * lock" caveat as the audit writer's KV backend: fine for demo-scale,
 * single-reviewer traffic; a real multi-writer system would need a
 * transaction or optimistic-lock retry loop here.
 */
export async function saveTransaction(transaction: Transaction): Promise<Transaction> {
  const redis = getRedisClient();
  const all = await loadAll();
  const idx = all.findIndex((tx) => tx.id === transaction.id);
  if (idx === -1) {
    all.push(transaction);
  } else {
    all[idx] = transaction;
  }
  await redis.set(TRANSACTIONS_KEY, JSON.stringify(all));
  return transaction;
}

export function resetTransactionCache(): void {
  // No in-memory cache in the KV backend.
}

export async function wipeAllTransactions(): Promise<void> {
  await getRedisClient().del(TRANSACTIONS_KEY);
}
