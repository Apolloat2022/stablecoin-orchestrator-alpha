'use client';

import { useState, type FormEvent } from 'react';
import { GlassPanel } from '@/components/ui/GlassPanel';
import type {
  FiatCurrency,
  FlowDirection,
  StablecoinSymbol,
} from '@/lib/types/transaction';

const FIAT_CURRENCIES: FiatCurrency[] = ['USD', 'EUR', 'GBP'];
const STABLECOIN_SYMBOLS: StablecoinSymbol[] = ['USDC', 'USDP', 'PYUSD'];

function inputClass(hasError: boolean) {
  return `w-full rounded-md border bg-black/20 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-sky-400/40 ${
    hasError ? 'border-rose-400/50' : 'border-white/10'
  }`;
}

export function InitiateTransactionForm({ onInitiated }: { onInitiated: () => void }) {
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [direction, setDirection] = useState<FlowDirection>('MINT');

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const fiatAmountDollars = parseFloat(String(form.get('fiatAmount')));
    const stablecoinAmount = parseFloat(String(form.get('stablecoinAmount')));

    const payload = {
      direction,
      originatingEntity: {
        name: form.get('originatingName'),
        lei: form.get('originatingLei'),
        jurisdiction: form.get('originatingJurisdiction'),
        accountRef: form.get('originatingAccountRef'),
      },
      counterparty: {
        name: form.get('counterpartyName'),
        lei: form.get('counterpartyLei'),
        jurisdiction: form.get('counterpartyJurisdiction'),
        walletAddress: form.get('counterpartyWallet'),
      },
      fiatAmount: Math.round(fiatAmountDollars * 100),
      fiatCurrency: form.get('fiatCurrency'),
      stablecoinAmount,
      stablecoinSymbol: form.get('stablecoinSymbol'),
    };

    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed with status ${res.status}`);
      }
      (e.target as HTMLFormElement).reset();
      setOpen(false);
      onInitiated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initiate transaction');
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-md bg-sky-500/90 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
      >
        + Initiate Settlement
      </button>
    );
  }

  return (
    <GlassPanel className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Initiate Fiat ⇄ Stablecoin Settlement</h3>
        <button
          onClick={() => setOpen(false)}
          className="text-xs text-slate-500 hover:text-slate-300"
        >
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex gap-2">
          {(['MINT', 'BURN'] as FlowDirection[]).map((d) => (
            <button
              type="button"
              key={d}
              onClick={() => setDirection(d)}
              className={`rounded-md border px-3 py-1 text-xs font-medium ${
                direction === d
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                  : 'border-white/10 text-slate-400'
              }`}
            >
              {d === 'MINT' ? 'MINT (Fiat → Stablecoin)' : 'BURN (Stablecoin → Fiat)'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Originating Entity
            </legend>
            <input name="originatingName" placeholder="Entity name" required className={inputClass(false)} />
            <input name="originatingLei" placeholder="LEI" required className={inputClass(false)} />
            <input
              name="originatingJurisdiction"
              placeholder="Jurisdiction (ISO alpha-2)"
              required
              maxLength={2}
              className={inputClass(false)}
            />
            <input
              name="originatingAccountRef"
              placeholder="Account ref (e.g. ****4821)"
              required
              className={inputClass(false)}
            />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
              Counterparty
            </legend>
            <input name="counterpartyName" placeholder="Entity name" required className={inputClass(false)} />
            <input name="counterpartyLei" placeholder="LEI" required className={inputClass(false)} />
            <input
              name="counterpartyJurisdiction"
              placeholder="Jurisdiction (ISO alpha-2)"
              required
              maxLength={2}
              className={inputClass(false)}
            />
            <input
              name="counterpartyWallet"
              placeholder="Wallet address (0x…)"
              required
              className={inputClass(false)}
            />
          </fieldset>
        </div>

        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Fiat Amount
            </label>
            <input
              name="fiatAmount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              required
              className={inputClass(false)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Currency
            </label>
            <select name="fiatCurrency" required className={inputClass(false)} defaultValue="USD">
              {FIAT_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Stablecoin Amount
            </label>
            <input
              name="stablecoinAmount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              required
              className={inputClass(false)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Symbol
            </label>
            <select name="stablecoinSymbol" required className={inputClass(false)} defaultValue="USDC">
              {STABLECOIN_SYMBOLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-sky-500/90 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit for AML Review'}
          </button>
        </div>
      </form>
    </GlassPanel>
  );
}
