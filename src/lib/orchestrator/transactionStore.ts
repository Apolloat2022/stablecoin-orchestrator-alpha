import type { Transaction } from '../types/transaction';
import { isKvConfigured } from '../kv/client';
import * as fileBackend from './transactionStore.file';
import * as kvBackend from './transactionStore.kv';

function backend() {
  return isKvConfigured() ? kvBackend : fileBackend;
}

export function listTransactions(): Promise<Transaction[]> {
  return backend().listTransactions();
}

export function getTransaction(id: string): Promise<Transaction | undefined> {
  return backend().getTransaction(id);
}

export function saveTransaction(transaction: Transaction): Promise<Transaction> {
  return backend().saveTransaction(transaction);
}

export function resetTransactionCache(): void {
  backend().resetTransactionCache();
}

export function wipeAllTransactions(): Promise<void> {
  return backend().wipeAllTransactions();
}
