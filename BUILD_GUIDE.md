# BUILD GUIDE — Stablecoin Treasury Settlement & Compliance Engine

**Project codename:** `stablecoin-orchestrator-alpha`
**Purpose:** Portfolio project demonstrating "Single-Threaded Owner" capability for a financial institution's digital asset initiative. Shows Web3 systems built "exam-ready" for bank regulators (SOX/AML-aligned patterns).
**Authored:** 2026-07-14
**Addendum (2026-07-15):** After deploying to Vercel, the live dashboard came
up empty — Vercel's serverless functions don't share a persistent writable
disk across invocations, so the file-based store below only ever works for
local dev and Docker (both long-running processes). `transactionStore.ts`
and `auditWriter.ts` were split into file-backed / KV-backed implementations
behind a dispatcher that auto-selects based on which Redis env vars are
present, so the "no external database" decision below still holds locally
and in Docker, while Vercel gets a working backend via Upstash Redis. See
the README's "Deploying to Vercel" section for setup.

---

## TL;DR / Execution Strategy

- **Delegate coding to Sonnet.** This is well-specified CRUD + state machine + dashboard work — no novel algorithms, no ambiguous requirements once this guide exists. Sonnet with this document as its spec will produce it reliably at a fraction of the token cost.
- The only subtle piece is the **hash-chained audit log** (Phase 2). Still fine for Sonnet because the hashing rules are defined exactly below — but have a stronger model (Opus/Fable) *review* Phase 2 output for the two classic mistakes:
  1. Non-canonical JSON serialization breaking hash verification.
  2. Race conditions in the sequence counter under concurrent writes.
- Everything runs in-process in Next.js 15 (App Router + Route Handlers). No real database, no real chain. The "immutability" story is a **hash-chained JSON append-only log** — the detail that makes this demo regulator-credible rather than just a pretty dashboard.

## Tech Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS
- Mock backend logic in Route Handlers (secure financial orchestrator pattern, mirroring the Apollo Tax Docker approach)
- Docker / docker-compose (single service)
- No external DB — JSONL file persistence + mock vector-DB retrieval interface

---

## 1. System Architecture

```mermaid
flowchart LR
    A[Treasury UI\nNext.js / React / Tailwind] -->|REST| B[Orchestrator API\nRoute Handlers]
    B --> C[Settlement State Machine\nInitiated → AML-Validated → Settled]
    C --> D[Mock AML Agent\nrisk scoring + rules]
    C --> E[Audit Trace Writer\nhash-chained append-only log]
    E --> F[(audit-log.jsonl\n+ mock vector index)]
    B --> G[Export Service\nCSV / PDF for auditors]
    D -->|score ≥ threshold| H[Exception Queue]
```

### Settlement State Machine

Transitions are one-directional. Every transition emits an audit trace **before** the state is committed (write-ahead, like a real ledger):

```
Initiated ──► AML-Validated ──► Settled
     │
     └──► Flagged (AML score ≥ 70) ──► Exception Queue ──► manual Approve/Reject
                                            (maker-checker: reviewer ID recorded)
```

> **Design note:** `FLAGGED` and `REJECTED` states are added beyond the three required statuses (`INITIATED`, `AML_VALIDATED`, `SETTLED`) because the Exception Queue needs a state that puts things in it. Illegal transitions must be rejected by the state machine, not silently ignored.

---

## 2. Transaction Schema

```typescript
// src/lib/types/transaction.ts
type SettlementStatus = 'INITIATED' | 'AML_VALIDATED' | 'FLAGGED' | 'SETTLED' | 'REJECTED';
type FlowDirection = 'MINT' | 'BURN';   // fiat→stablecoin vs stablecoin→fiat

interface Transaction {
  id: string;                     // UUID v4, internal primary key
  txHash: string;                 // mock keccak-style hash: '0x' + sha256(id + nonce)
  direction: FlowDirection;
  status: SettlementStatus;

  // Parties
  originatingEntity: {
    name: string;                 // e.g. "Meridian Capital LLC"
    lei: string;                  // Legal Entity Identifier (mock 20-char) — regulator-credible touch
    jurisdiction: string;         // ISO 3166-1 alpha-2
    accountRef: string;           // masked fiat account, e.g. "****4821"
  };
  counterparty: {
    name: string;
    lei: string;
    jurisdiction: string;
    walletAddress: string;        // mock 0x address for the stablecoin leg
  };

  // Value
  fiatAmount: number;             // store as integer cents to avoid float drift
  fiatCurrency: 'USD' | 'EUR' | 'GBP';
  stablecoinAmount: number;
  stablecoinSymbol: 'USDC' | 'USDP' | 'PYUSD';

  // Compliance
  amlRiskScore: number | null;    // 0–100, null until the AML agent runs
  amlCheckResult: {
    result: 'PASS' | 'FLAG' | null;
    rulesTriggered: string[];     // e.g. ['SANCTIONS_JURISDICTION', 'VELOCITY_LIMIT']
    checkedAt: string | null;     // ISO 8601 UTC
    reviewedBy: string | null;    // reviewer ID if manually cleared from Exception Queue
  };

  // Timestamps — one per lifecycle stage, never mutated once set
  initiatedAt: string;
  amlValidatedAt: string | null;
  settlementTimestamp: string | null;
}
```

---

## 3. Audit Trace Schema (the "InsurAgent" pattern)

```typescript
// src/lib/types/audit.ts
interface AuditTrace {
  traceId: string;                // UUID
  sequence: number;               // monotonic, gap-free — auditors check for gaps
  timestamp: string;              // ISO 8601 UTC
  txId: string;
  txHash: string;
  event: 'TX_INITIATED' | 'AML_CHECK_COMPLETED' | 'TX_FLAGGED'
       | 'EXCEPTION_RESOLVED' | 'TX_SETTLED' | 'TX_REJECTED' | 'AUDIT_EXPORTED';
  previousStatus: SettlementStatus | null;
  newStatus: SettlementStatus;
  amlSnapshot: { score: number | null; result: string | null; rulesTriggered: string[] };
  actor: string;                  // 'system:orchestrator' | 'agent:aml-engine' | 'user:<id>'
  previousTraceHash: string;      // ← hash chain: sha256 of the prior record
  traceHash: string;              // sha256(canonical JSON of this record minus traceHash)
}
```

### Key design decisions (document these in the README — they're what interviewers/regulators probe)

1. **Hash chaining** — each trace embeds the previous trace's hash, so tampering with any historical record invalidates every subsequent hash. Include a `GET /api/audit/verify` endpoint that re-walks the chain and returns `VALID` / `TAMPERED` — a one-click demo of immutability.
2. **Append-only JSONL** — write to `data/audit-log.jsonl` (one JSON object per line, append mode only). The "mock vector DB" is a thin retrieval layer over it: keyword/metadata search behind an interface shaped like a vector store (`search(query): AuditTrace[]`), so the RAG framing is honest without embedding dependencies.
3. **Canonical serialization rule for hashing:** sort object keys alphabetically, no whitespace, UTF-8, `traceHash` field excluded from its own hash input. State this explicitly in code comments — it is the #1 source of verification bugs.
4. **Sequence integrity:** the sequence counter must be gap-free and monotonic; serialize writes through a single writer (async mutex or queued appends) to avoid races.

---

## 4. File Structure

```
stablecoin-orchestrator-alpha/
├── README.md                        # architecture + compliance rationale (portfolio centerpiece)
├── BUILD_GUIDE.md                   # this document
├── docker-compose.yml               # single service — mirrors Apollo Tax approach
├── Dockerfile
├── data/
│   ├── audit-log.jsonl              # append-only, gitignored, seeded on first run
│   └── transactions.json            # mock persistence
├── src/
│   ├── app/
│   │   ├── layout.tsx / globals.css
│   │   ├── page.tsx                 # Treasury dashboard
│   │   ├── exceptions/page.tsx      # Exception Queue
│   │   ├── audit/page.tsx           # Audit trail explorer + chain-verify button
│   │   └── api/
│   │       ├── transactions/route.ts        # GET list, POST initiate
│   │       ├── transactions/[id]/route.ts   # GET detail
│   │       ├── transactions/[id]/resolve/route.ts  # POST approve/reject exception
│   │       ├── audit/route.ts               # GET traces (search/filter)
│   │       ├── audit/verify/route.ts        # GET chain-integrity check
│   │       └── audit/export/route.ts        # GET ?format=csv|pdf
│   ├── lib/
│   │   ├── types/                   # transaction.ts, audit.ts
│   │   ├── orchestrator/
│   │   │   ├── stateMachine.ts      # transition rules, rejects illegal transitions
│   │   │   ├── settlementEngine.ts  # mint/burn flow driver (simulated async delays)
│   │   │   └── amlAgent.ts          # scoring rules: jurisdiction, amount, velocity
│   │   ├── audit/
│   │   │   ├── auditWriter.ts       # hash chain + append-only enforcement
│   │   │   ├── auditStore.ts        # mock vector-DB retrieval interface
│   │   │   └── exporter.ts          # CSV + PDF generation
│   │   └── seed.ts                  # ~25 realistic seeded transactions, 3–4 flagged
│   └── components/
│       ├── dashboard/               # SettlementTable, StatusBadge, MetricsRow, FlowChart
│       ├── exceptions/              # ExceptionCard, ResolveModal (captures reviewer ID + note)
│       ├── audit/                   # TraceTimeline, ChainIntegrityBadge, ExportButton
│       └── ui/                      # GlassPanel, shared primitives
└── (config: package.json, tsconfig, tailwind, next.config)
```

---

## 5. Mock AML Agent Rules

Score 0–100; `score ≥ 70` → `FLAGGED` → Exception Queue. Suggested rule set:

| Rule ID | Trigger | Points |
|---|---|---|
| `SANCTIONS_JURISDICTION` | Either party's jurisdiction on a mock watchlist (e.g. fictional codes) | +50 |
| `LARGE_TRANSACTION` | fiatAmount > $1,000,000 | +25 |
| `VELOCITY_LIMIT` | >3 transactions from same originating entity within 24h | +20 |
| `NEW_COUNTERPARTY` | Counterparty wallet never seen before | +10 |
| `ROUND_AMOUNT` | Suspiciously round amount (structuring heuristic) | +10 |

Every check writes an `AML_CHECK_COMPLETED` audit trace with the full `amlSnapshot`, pass or fail.

---

## 6. Regulatory Dashboard — Design Persona

"Glassmorphism, but bank-stable":

- Dark navy/slate base; **subtle** translucency on panels (low blur, high-contrast text — WCAG AA)
- Single accent color (institutional blue/teal)
- Status colors reserved strictly for status: green = settled, amber = pending/initiated, red = flagged/rejected
- Tabular numerals for all amounts; dense data tables over cards; no decorative gradients

### Required views

1. **Treasury Dashboard** (`/`) — real-time settlement status table, metrics row (total volume, pending, flagged count), mint/burn flow indicator.
2. **Exception Queue** (`/exceptions`) — flagged transactions with triggered rules; Resolve modal captures reviewer ID + note (maker-checker), Approve → `AML_VALIDATED`, Reject → `REJECTED`.
3. **Audit Explorer** (`/audit`) — trace timeline per transaction, chain-integrity badge (calls `/api/audit/verify`), **Export to Auditor** button → CSV/PDF of the audit trail (SOX simulation). Export itself logs an `AUDIT_EXPORTED` trace.

---

## 7. Build Phases & Delegation Plan

| Phase | Scope | Delegate to |
|---|---|---|
| 1 | Scaffold Next.js 15 + TS + Tailwind, types, seed data, Docker | **Sonnet** |
| 2 | State machine + AML agent + audit writer (hash chain) + verify endpoint | **Sonnet**, then review output with a stronger model |
| 3 | API route handlers + CSV/PDF export | **Sonnet** |
| 4 | Dashboard, Exception Queue, Audit explorer UI | **Sonnet** |
| 5 | README with architecture diagram + compliance rationale, demo script | **Sonnet** draft, human polish |

### Phase 2 review checklist (the two classic failure modes)

- [ ] Hash verification uses the exact same canonical serialization as hash creation (sorted keys, no whitespace, `traceHash` excluded).
- [ ] Audit writes are serialized (no interleaved appends corrupting the chain or duplicating sequence numbers).
- [ ] Tampering with any line in `audit-log.jsonl` makes `/api/audit/verify` return `TAMPERED`.
- [ ] Illegal state transitions (e.g. `SETTLED` → `INITIATED`) throw and emit no trace.

---

## 8. Demo Script (for portfolio walkthrough)

1. Open dashboard — seeded transactions across all statuses.
2. Initiate a new MINT transaction → watch it move `INITIATED` → `AML_VALIDATED` → `SETTLED` with simulated delays.
3. Initiate one with a watchlisted jurisdiction → lands in Exception Queue → resolve it as a named reviewer → show the reviewer ID in the audit trace.
4. Open Audit Explorer → show chain-integrity badge `VALID`.
5. Hand-edit one line of `data/audit-log.jsonl` → badge flips to `TAMPERED` (the money shot).
6. Click **Export to Auditor** → download CSV, note the export itself was logged.
