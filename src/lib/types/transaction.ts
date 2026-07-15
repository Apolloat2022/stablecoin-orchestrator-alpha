export type SettlementStatus =
  | 'INITIATED'
  | 'AML_VALIDATED'
  | 'FLAGGED'
  | 'SETTLED'
  | 'REJECTED';

export type FlowDirection = 'MINT' | 'BURN';

export type FiatCurrency = 'USD' | 'EUR' | 'GBP';

export type StablecoinSymbol = 'USDC' | 'USDP' | 'PYUSD';

export type AmlResult = 'PASS' | 'FLAG' | null;

export interface Party {
  name: string;
  lei: string;
  jurisdiction: string;
}

export interface OriginatingEntity extends Party {
  accountRef: string;
}

export interface Counterparty extends Party {
  walletAddress: string;
}

export interface AmlCheckResult {
  result: AmlResult;
  rulesTriggered: string[];
  checkedAt: string | null;
  reviewedBy: string | null;
  reviewNote?: string | null;
}

export interface Transaction {
  id: string;
  txHash: string;
  direction: FlowDirection;
  status: SettlementStatus;

  originatingEntity: OriginatingEntity;
  counterparty: Counterparty;

  fiatAmount: number;
  fiatCurrency: FiatCurrency;
  stablecoinAmount: number;
  stablecoinSymbol: StablecoinSymbol;

  amlRiskScore: number | null;
  amlCheckResult: AmlCheckResult;

  initiatedAt: string;
  amlValidatedAt: string | null;
  settlementTimestamp: string | null;
}

export interface InitiateTransactionInput {
  direction: FlowDirection;
  originatingEntity: OriginatingEntity;
  counterparty: Counterparty;
  fiatAmount: number;
  fiatCurrency: FiatCurrency;
  stablecoinAmount: number;
  stablecoinSymbol: StablecoinSymbol;
}
