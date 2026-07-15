import type {
  Counterparty,
  FiatCurrency,
  FlowDirection,
  InitiateTransactionInput,
  OriginatingEntity,
  StablecoinSymbol,
} from '../types/transaction';

const DIRECTIONS: FlowDirection[] = ['MINT', 'BURN'];
const FIAT_CURRENCIES: FiatCurrency[] = ['USD', 'EUR', 'GBP'];
const STABLECOIN_SYMBOLS: StablecoinSymbol[] = ['USDC', 'USDP', 'PYUSD'];

export type ValidationResult =
  | { ok: true; value: InitiateTransactionInput }
  | { ok: false; error: string };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateParty(
  value: unknown,
  requiredKeys: string[],
  label: string
): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null) {
    return { ok: false, error: `${label} must be an object` };
  }
  const record = value as Record<string, unknown>;
  for (const key of requiredKeys) {
    if (!isNonEmptyString(record[key])) {
      return { ok: false, error: `${label}.${key} is required` };
    }
  }
  return { ok: true, value: record as Record<string, string> };
}

export function validateInitiateInput(body: unknown): ValidationResult {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const b = body as Record<string, unknown>;

  if (!DIRECTIONS.includes(b.direction as FlowDirection)) {
    return { ok: false, error: `direction must be one of ${DIRECTIONS.join(', ')}` };
  }

  const originating = validateParty(
    b.originatingEntity,
    ['name', 'lei', 'jurisdiction', 'accountRef'],
    'originatingEntity'
  );
  if (!originating.ok) return originating;
  const originatingEntity = originating.value as unknown as OriginatingEntity;

  const counterparty = validateParty(
    b.counterparty,
    ['name', 'lei', 'jurisdiction', 'walletAddress'],
    'counterparty'
  );
  if (!counterparty.ok) return counterparty;
  const counterpartyEntity = counterparty.value as unknown as Counterparty;

  if (typeof b.fiatAmount !== 'number' || !Number.isFinite(b.fiatAmount) || b.fiatAmount <= 0) {
    return { ok: false, error: 'fiatAmount must be a positive number (integer cents)' };
  }
  if (!FIAT_CURRENCIES.includes(b.fiatCurrency as FiatCurrency)) {
    return { ok: false, error: `fiatCurrency must be one of ${FIAT_CURRENCIES.join(', ')}` };
  }
  if (
    typeof b.stablecoinAmount !== 'number' ||
    !Number.isFinite(b.stablecoinAmount) ||
    b.stablecoinAmount <= 0
  ) {
    return { ok: false, error: 'stablecoinAmount must be a positive number' };
  }
  if (!STABLECOIN_SYMBOLS.includes(b.stablecoinSymbol as StablecoinSymbol)) {
    return { ok: false, error: `stablecoinSymbol must be one of ${STABLECOIN_SYMBOLS.join(', ')}` };
  }

  return {
    ok: true,
    value: {
      direction: b.direction as FlowDirection,
      originatingEntity: originatingEntity,
      counterparty: counterpartyEntity,
      fiatAmount: b.fiatAmount,
      fiatCurrency: b.fiatCurrency as FiatCurrency,
      stablecoinAmount: b.stablecoinAmount,
      stablecoinSymbol: b.stablecoinSymbol as StablecoinSymbol,
    },
  };
}
