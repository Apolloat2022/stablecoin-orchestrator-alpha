import crypto from 'node:crypto';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  Transaction,
  OriginatingEntity,
  Counterparty,
  FlowDirection,
  FiatCurrency,
  StablecoinSymbol,
} from './types/transaction';
import { runAmlCheck } from './orchestrator/amlAgent';
import { appendAuditTrace, resetChainStateCache } from './audit/auditWriter';
import { saveTransaction, resetTransactionCache } from './orchestrator/transactionStore';

/**
 * Seed data is produced by driving the real amlAgent + auditWriter code
 * paths (not hand-crafted JSON), so the resulting hash chain and AML
 * outcomes are guaranteed consistent with how the live engine behaves.
 */

function mockLei(seed: string): string {
  return crypto.createHash('sha1').update(seed).digest('hex').slice(0, 20).toUpperCase();
}
function mockWallet(seed: string): string {
  return '0x' + crypto.createHash('sha1').update(seed).digest('hex').slice(0, 40);
}
function mockAccountRef(seed: string): string {
  return '****' + crypto.createHash('sha1').update(seed).digest('hex').slice(0, 4).toUpperCase();
}
function generateTxHash(id: string): string {
  const nonce = crypto.randomBytes(8).toString('hex');
  return '0x' + crypto.createHash('sha256').update(`${id}:${nonce}`).digest('hex');
}

function entity(name: string, jurisdiction: string): OriginatingEntity {
  return { name, lei: mockLei(name), jurisdiction, accountRef: mockAccountRef(name) };
}
function party(name: string, jurisdiction: string): Counterparty {
  return { name, lei: mockLei(name), jurisdiction, walletAddress: mockWallet(name) };
}

const ORIGINATORS = {
  meridian: entity('Meridian Capital LLC', 'US'),
  solstice: entity('Solstice Trading Partners', 'GB'),
  harborlight: entity('Harborlight Fund Services', 'SG'),
  northbridge: entity('Northbridge Digital Assets', 'US'),
  vantage: entity('Vantage Point Capital', 'DE'),
  ashford: entity('Ashford Global Markets', 'JP'),
  redwood: entity('Redwood Settlement Corp', 'US'),
  pinegate: entity('Pinegate Financial Group', 'GB'),
  casimir: entity('Casimir Trade Finance', 'IR'),
  draymont: entity('Draymont Holdings', 'KP'),
};

const COUNTERPARTIES = {
  aurelius: party('Aurelius Digital Custody', 'US'),
  blackfern: party('Blackfern Liquidity Ltd', 'GB'),
  coralbay: party('Coral Bay Settlement', 'SG'),
  duskwood: party('Duskwood Capital Markets', 'DE'),
  ferrovia: party('Ferrovia Trust Co', 'JP'),
  granitepeak: party('Granite Peak OTC Desk', 'US'),
  hollowbrook: party('Hollowbrook Exchange', 'CH'),
  ivorycoast: party('Ivory Coast Trade Bank', 'FR'),
  juniperbridge: party('Juniper Bridge Partners', 'SY'),
  kestrelpoint: party('Kestrel Point Custody', 'CU'),
  larkspur: party('Larkspur Trade LLC', 'US'),
};

interface SeedSpec {
  daysAgo: number;
  minutesAgo?: number;
  direction: FlowDirection;
  originatingEntity: OriginatingEntity;
  counterparty: Counterparty;
  fiatAmountCents: number;
  fiatCurrency: FiatCurrency;
  stablecoinSymbol: StablecoinSymbol;
  skipAmlCheck?: boolean;
  settleImmediately?: boolean;
  resolveFlaggedAs?: { decision: 'APPROVE' | 'REJECT'; reviewerId: string; note: string };
}

// Ordered oldest -> newest so each transaction's "prior transactions" view
// (used for velocity / new-counterparty checks) matches real-time accrual.
const SPECS: SeedSpec[] = [
  { daysAgo: 9, direction: 'MINT', originatingEntity: ORIGINATORS.solstice, counterparty: COUNTERPARTIES.aurelius, fiatAmountCents: 4_738_219, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 9, minutesAgo: -120, direction: 'MINT', originatingEntity: ORIGINATORS.harborlight, counterparty: COUNTERPARTIES.coralbay, fiatAmountCents: 2_150_075, fiatCurrency: 'USD', stablecoinSymbol: 'USDP' },
  { daysAgo: 8, direction: 'BURN', originatingEntity: ORIGINATORS.redwood, counterparty: COUNTERPARTIES.granitepeak, fiatAmountCents: 8_924_450, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 8, minutesAgo: -90, direction: 'MINT', originatingEntity: ORIGINATORS.vantage, counterparty: COUNTERPARTIES.duskwood, fiatAmountCents: 1_305_988, fiatCurrency: 'EUR', stablecoinSymbol: 'USDC' },
  { daysAgo: 7, direction: 'MINT', originatingEntity: ORIGINATORS.ashford, counterparty: COUNTERPARTIES.ferrovia, fiatAmountCents: 3_412_600, fiatCurrency: 'USD', stablecoinSymbol: 'PYUSD' },
  { daysAgo: 7, minutesAgo: -60, direction: 'BURN', originatingEntity: ORIGINATORS.pinegate, counterparty: COUNTERPARTIES.hollowbrook, fiatAmountCents: 962_340, fiatCurrency: 'GBP', stablecoinSymbol: 'USDC' },
  { daysAgo: 6, direction: 'MINT', originatingEntity: ORIGINATORS.solstice, counterparty: COUNTERPARTIES.aurelius, fiatAmountCents: 5_501_200, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  {
    daysAgo: 6, minutesAgo: -30, direction: 'MINT', originatingEntity: ORIGINATORS.casimir,
    counterparty: COUNTERPARTIES.ivorycoast, fiatAmountCents: 150_000_000, fiatCurrency: 'USD', stablecoinSymbol: 'USDC',
  }, // IR + LARGE -> FLAG (75)
  { daysAgo: 5, direction: 'MINT', originatingEntity: ORIGINATORS.harborlight, counterparty: COUNTERPARTIES.coralbay, fiatAmountCents: 1_847_650, fiatCurrency: 'USD', stablecoinSymbol: 'USDP' },
  { daysAgo: 5, minutesAgo: -45, direction: 'BURN', originatingEntity: ORIGINATORS.northbridge, counterparty: COUNTERPARTIES.granitepeak, fiatAmountCents: 6_233_410, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  // Meridian velocity cluster: 5 transactions within ~90 minutes on day 4
  { daysAgo: 4, minutesAgo: 0, direction: 'MINT', originatingEntity: ORIGINATORS.meridian, counterparty: COUNTERPARTIES.aurelius, fiatAmountCents: 2_240_000, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 4, minutesAgo: -20, direction: 'MINT', originatingEntity: ORIGINATORS.meridian, counterparty: COUNTERPARTIES.blackfern, fiatAmountCents: 1_998_500, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 4, minutesAgo: -40, direction: 'MINT', originatingEntity: ORIGINATORS.meridian, counterparty: COUNTERPARTIES.coralbay, fiatAmountCents: 3_105_220, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 4, minutesAgo: -60, direction: 'MINT', originatingEntity: ORIGINATORS.meridian, counterparty: COUNTERPARTIES.duskwood, fiatAmountCents: 2_760_900, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 4, minutesAgo: -80, direction: 'MINT', originatingEntity: ORIGINATORS.meridian, counterparty: COUNTERPARTIES.ferrovia, fiatAmountCents: 2_405_775, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' }, // 5th same-day -> VELOCITY_LIMIT hit (score 20, still PASS)
  {
    daysAgo: 3, direction: 'MINT', originatingEntity: ORIGINATORS.draymont,
    counterparty: COUNTERPARTIES.larkspur, fiatAmountCents: 3_000_000, fiatCurrency: 'USD', stablecoinSymbol: 'USDC',
  }, // KP + NEW_COUNTERPARTY + ROUND -> FLAG (70), resolved below
  {
    daysAgo: 3, minutesAgo: -30, direction: 'BURN', originatingEntity: ORIGINATORS.northbridge,
    counterparty: COUNTERPARTIES.juniperbridge, fiatAmountCents: 4_000_000, fiatCurrency: 'USD', stablecoinSymbol: 'USDC',
  }, // SY counterparty + NEW_COUNTERPARTY + ROUND -> FLAG (70), left pending
  { daysAgo: 2, direction: 'MINT', originatingEntity: ORIGINATORS.vantage, counterparty: COUNTERPARTIES.duskwood, fiatAmountCents: 2_890_140, fiatCurrency: 'EUR', stablecoinSymbol: 'USDC' },
  { daysAgo: 2, minutesAgo: -50, direction: 'MINT', originatingEntity: ORIGINATORS.ashford, counterparty: COUNTERPARTIES.ferrovia, fiatAmountCents: 1_120_600, fiatCurrency: 'USD', stablecoinSymbol: 'PYUSD' },
  {
    daysAgo: 2, minutesAgo: -80, direction: 'BURN', originatingEntity: ORIGINATORS.redwood,
    counterparty: COUNTERPARTIES.kestrelpoint, fiatAmountCents: 175_000_000, fiatCurrency: 'USD', stablecoinSymbol: 'USDC',
  }, // CU + LARGE -> FLAG (75), left pending
  { daysAgo: 1, direction: 'MINT', originatingEntity: ORIGINATORS.solstice, counterparty: COUNTERPARTIES.aurelius, fiatAmountCents: 3_360_450, fiatCurrency: 'USD', stablecoinSymbol: 'USDC' },
  { daysAgo: 1, minutesAgo: -40, direction: 'MINT', originatingEntity: ORIGINATORS.pinegate, counterparty: COUNTERPARTIES.hollowbrook, fiatAmountCents: 812_990, fiatCurrency: 'GBP', stablecoinSymbol: 'USDC' },
  { daysAgo: 1, minutesAgo: -70, direction: 'BURN', originatingEntity: ORIGINATORS.harborlight, counterparty: COUNTERPARTIES.coralbay, fiatAmountCents: 2_674_310, fiatCurrency: 'USD', stablecoinSymbol: 'USDP' },
  { daysAgo: 0, minutesAgo: 180, direction: 'MINT', originatingEntity: ORIGINATORS.vantage, counterparty: COUNTERPARTIES.duskwood, fiatAmountCents: 1_940_500, fiatCurrency: 'EUR', stablecoinSymbol: 'USDC', settleImmediately: false },
  { daysAgo: 0, minutesAgo: 45, direction: 'MINT', originatingEntity: ORIGINATORS.northbridge, counterparty: COUNTERPARTIES.granitepeak, fiatAmountCents: 2_215_600, fiatCurrency: 'USD', stablecoinSymbol: 'USDC', skipAmlCheck: true },
];

// One of the two designed FLAG cases gets resolved by a reviewer so the
// audit trail also demonstrates EXCEPTION_RESOLVED / TX_REJECTED events.
const RESOLUTIONS: Record<string, { decision: 'APPROVE' | 'REJECT'; reviewerId: string; note: string }> = {
  'Draymont Holdings': { decision: 'REJECT', reviewerId: 'compliance.jhalpert', note: 'Counterparty jurisdiction on sanctions watchlist; no license on file.' },
};

function computeInitiatedAt(now: number, spec: SeedSpec): string {
  const dayMs = spec.daysAgo * 24 * 60 * 60 * 1000;
  const minuteMs = (spec.minutesAgo ?? 0) * 60 * 1000;
  return new Date(now - dayMs - minuteMs).toISOString();
}

export async function runSeed(): Promise<void> {
  resetChainStateCache();
  resetTransactionCache();

  const dataDir = path.join(process.cwd(), 'data');
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(path.join(dataDir, 'transactions.json'), '[]', 'utf-8');
  await fs.writeFile(path.join(dataDir, 'audit-log.jsonl'), '', 'utf-8');
  resetChainStateCache();
  resetTransactionCache();

  const now = Date.now();
  const created: Transaction[] = [];

  for (const spec of SPECS) {
    const id = randomUUID();
    const initiatedAt = computeInitiatedAt(now, spec);
    const txHash = generateTxHash(id);

    let tx: Transaction = {
      id,
      txHash,
      direction: spec.direction,
      status: 'INITIATED',
      originatingEntity: spec.originatingEntity,
      counterparty: spec.counterparty,
      fiatAmount: spec.fiatAmountCents,
      fiatCurrency: spec.fiatCurrency,
      stablecoinAmount: spec.fiatAmountCents / 100,
      stablecoinSymbol: spec.stablecoinSymbol,
      amlRiskScore: null,
      amlCheckResult: { result: null, rulesTriggered: [], checkedAt: null, reviewedBy: null, reviewNote: null },
      initiatedAt,
      amlValidatedAt: null,
      settlementTimestamp: null,
    };

    await saveTransaction(tx);
    await appendAuditTrace({
      txId: tx.id,
      txHash: tx.txHash,
      event: 'TX_INITIATED',
      previousStatus: null,
      newStatus: 'INITIATED',
      amlSnapshot: { score: null, result: null, rulesTriggered: [] },
      actor: 'system:orchestrator',
    });

    if (!spec.skipAmlCheck) {
      const outcome = runAmlCheck(tx, created);
      const checkedAt = new Date(new Date(initiatedAt).getTime() + 15_000).toISOString();
      const newStatus = outcome.result === 'FLAG' ? 'FLAGGED' : 'AML_VALIDATED';

      tx = {
        ...tx,
        status: newStatus,
        amlRiskScore: outcome.score,
        amlCheckResult: { result: outcome.result, rulesTriggered: outcome.rulesTriggered, checkedAt, reviewedBy: null, reviewNote: null },
        amlValidatedAt: newStatus === 'AML_VALIDATED' ? checkedAt : null,
      };
      await saveTransaction(tx);

      const amlSnapshot = { score: outcome.score, result: outcome.result, rulesTriggered: outcome.rulesTriggered };
      await appendAuditTrace({
        txId: tx.id, txHash: tx.txHash, event: 'AML_CHECK_COMPLETED',
        previousStatus: 'INITIATED', newStatus, amlSnapshot, actor: 'agent:aml-engine',
      });

      if (newStatus === 'FLAGGED') {
        await appendAuditTrace({
          txId: tx.id, txHash: tx.txHash, event: 'TX_FLAGGED',
          previousStatus: 'INITIATED', newStatus: 'FLAGGED', amlSnapshot, actor: 'agent:aml-engine',
        });

        const resolution = RESOLUTIONS[tx.originatingEntity.name];
        if (resolution) {
          const resolvedStatus = resolution.decision === 'APPROVE' ? 'AML_VALIDATED' : 'REJECTED';
          const resolvedAt = new Date(new Date(checkedAt).getTime() + 3_600_000).toISOString();
          tx = {
            ...tx,
            status: resolvedStatus,
            amlCheckResult: { ...tx.amlCheckResult, reviewedBy: resolution.reviewerId, reviewNote: resolution.note },
            amlValidatedAt: resolvedStatus === 'AML_VALIDATED' ? resolvedAt : null,
          };
          await saveTransaction(tx);
          await appendAuditTrace({
            txId: tx.id, txHash: tx.txHash, event: 'EXCEPTION_RESOLVED',
            previousStatus: 'FLAGGED', newStatus: resolvedStatus, amlSnapshot,
            actor: `user:${resolution.reviewerId}`,
          });
          if (resolvedStatus === 'REJECTED') {
            await appendAuditTrace({
              txId: tx.id, txHash: tx.txHash, event: 'TX_REJECTED',
              previousStatus: 'FLAGGED', newStatus: 'REJECTED', amlSnapshot,
              actor: `user:${resolution.reviewerId}`,
            });
          }
        }
      } else if (spec.settleImmediately !== false) {
        const settledAt = new Date(new Date(checkedAt).getTime() + 120_000).toISOString();
        tx = { ...tx, status: 'SETTLED', settlementTimestamp: settledAt };
        await saveTransaction(tx);
        await appendAuditTrace({
          txId: tx.id, txHash: tx.txHash, event: 'TX_SETTLED',
          previousStatus: 'AML_VALIDATED', newStatus: 'SETTLED', amlSnapshot, actor: 'system:orchestrator',
        });
      }
    }

    created.push(tx);
  }

  const summary = created.reduce<Record<string, number>>((acc, t) => {
    acc[t.status] = (acc[t.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(`Seeded ${created.length} transactions:`, summary);
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
