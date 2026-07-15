import fs from 'node:fs/promises';
import path from 'node:path';
import type { Transaction } from '../types/transaction';

const TRANSACTIONS_PATH = path.join(process.cwd(), 'data', 'transactions.json');

let cache: Transaction[] | null = null;
// Serializes reads-then-writes so concurrent mutations can't clobber each
// other within this process (local dev / the Docker container — a
// long-running Node process). See transactionStore.kv.ts for the
// serverless-compatible alternative.
let ioQueue: Promise<unknown> = Promise.resolve();

async function ensureDataDir() {
  await fs.mkdir(path.dirname(TRANSACTIONS_PATH), { recursive: true });
}

async function load(): Promise<Transaction[]> {
  if (cache) return cache;
  await ensureDataDir();
  try {
    const content = await fs.readFile(TRANSACTIONS_PATH, 'utf-8');
    cache = JSON.parse(content) as Transaction[];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      cache = [];
    } else {
      throw err;
    }
  }
  return cache;
}

async function persist(transactions: Transaction[]): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(TRANSACTIONS_PATH, JSON.stringify(transactions, null, 2), 'utf-8');
  cache = transactions;
}

export function listTransactions(): Promise<Transaction[]> {
  return ioQueue.then(() => load());
}

export function getTransaction(id: string): Promise<Transaction | undefined> {
  return ioQueue.then(async () => {
    const all = await load();
    return all.find((tx) => tx.id === id);
  });
}

export function saveTransaction(transaction: Transaction): Promise<Transaction> {
  const result = ioQueue.then(async () => {
    const all = await load();
    const idx = all.findIndex((tx) => tx.id === transaction.id);
    if (idx === -1) {
      all.push(transaction);
    } else {
      all[idx] = transaction;
    }
    await persist(all);
    return transaction;
  });
  ioQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

export function resetTransactionCache(): void {
  cache = null;
}

export async function wipeAllTransactions(): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(TRANSACTIONS_PATH, '[]', 'utf-8');
  cache = null;
}
