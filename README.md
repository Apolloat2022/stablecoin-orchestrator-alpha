# Stablecoin Treasury Settlement & Compliance Engine

A portfolio project demonstrating a "Single-Threaded Owner"-style build of a
bank-grade digital asset system: a fiat ⇄ stablecoin settlement orchestrator
with an immutable, hash-chained compliance audit trail — built to be
"exam-ready" for SOX/AML-style regulatory review.

See [`BUILD_GUIDE.md`](./BUILD_GUIDE.md) for the full architecture spec this
project was built from.

## What this demonstrates

- **A settlement state machine** that enforces legal transitions only
  (`INITIATED → AML_VALIDATED/FLAGGED → SETTLED/REJECTED`), with a mock AML
  agent scoring every transaction against jurisdiction, size, velocity, and
  structuring heuristics.
- **An immutable audit trail** — every status change writes a SHA-256
  hash-chained record to an append-only log. Tampering with any historical
  record is detectable by re-walking the chain, exposed via a one-click
  `/api/audit/verify` endpoint and a live badge in the UI.
- **A maker-checker Exception Queue** for transactions the AML agent flags,
  requiring a named reviewer and note before a transaction can proceed or be
  rejected — both actions themselves audited.
- **A SOX-style export** — the full audit trail can be exported as CSV or PDF
  for an auditor, and the export action itself is logged.

## Tech stack

Next.js 15 (App Router, Route Handlers), TypeScript, Tailwind CSS v4, Node's
built-in `crypto` for hashing, `pdfkit` for PDF export.

Persistence has two interchangeable backends behind the same interface
(`lib/orchestrator/transactionStore.ts`, `lib/audit/auditWriter.ts`), chosen
automatically at call time based on whether Redis env vars are present:

- **File-based** (local dev, Docker) — a JSON transaction store plus an
  append-only JSONL audit log under `data/`. No external dependency; this is
  the backend BUILD_GUIDE.md's "no external database" decision describes.
- **Upstash Redis** (Vercel) — serverless functions don't share a persistent
  writable disk across invocations, so the file backend can't work there.
  When deployed on Vercel with an Upstash Redis integration attached, the
  same functions transparently read/write Redis instead — an atomic `INCR`
  for the audit sequence counter, `RPUSH`/`LRANGE` for the append-only log,
  and a JSON blob for the transaction list.

Either way, the retrieval layer (`lib/audit/auditStore.ts`) is shaped like a
vector-store `search(query)` interface, so the "RAG-based logging" framing
is honest without pulling in embedding infrastructure for a dataset this
size.

## Running locally

```bash
npm install
npm run seed   # populates data/transactions.json and data/audit-log.jsonl
npm run dev    # http://localhost:3000
```

`npm run seed` drives the real AML agent, state machine, and audit writer to
produce 25 transactions spanning every settlement status — including a
velocity-limit trigger, four AML-flagged transactions (one resolved by a
reviewer, three left open in the Exception Queue), and one transaction left
mid-flight to show live status progression. It is safe to re-run; it resets
`data/` each time.

## Running with Docker

```bash
docker compose build
docker compose --profile tools run --rm seed   # one-time: populate the data volume
docker compose up app                          # http://localhost:3000
```

The `seed` service runs from the `builder` Docker stage (which still has the
full toolchain, including `tsx`) so the `app` service's runtime image can
stay a lean Next.js `output: "standalone"` build. Both services share the
`treasury-data` named volume, so seeded data persists across `app` restarts
and rebuilds.

## Deploying to Vercel

1. Import the repo into Vercel and deploy as normal (no config needed beyond
   the default Next.js build).
2. In the project's **Storage** tab, add an **Upstash for Redis** integration
   (Marketplace → Redis). This injects `KV_REST_API_URL` /
   `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` /
   `UPSTASH_REDIS_REST_TOKEN`, depending on integration version) into the
   project's environment variables — `lib/kv/client.ts` checks for either
   naming. Redeploy so the running functions pick up the new env vars.
3. Populate the live store once:
   ```bash
   vercel link          # if not already linked to this project
   vercel env pull .env.local
   npm run seed         # writes to the same Redis the deployment reads from
   ```
   `.env.local` is gitignored, so this never commits credentials.

Without step 2, the deployment silently falls back to the file backend,
which will appear to work for a single request and then lose all data on
the next serverless invocation — there is no error, just an empty dashboard.

## Demo script

1. Open the **Treasury Dashboard** (`/`) — seeded transactions across every
   status, with live metrics (settled volume, pending count, exception
   count).
2. Click **Initiate Settlement**, submit a MINT transaction — watch it move
   `Initiated → AML Validated → Settled` over a few seconds (simulated
   settlement latency).
3. Submit one with a sanctioned jurisdiction (try `KP`, `IR`, `SY`, or `CU`)
   — it lands in the **Exception Queue** (`/exceptions`) instead of
   auto-settling.
4. Resolve it as a named reviewer with a note — Approve routes it back into
   settlement; Reject ends its lifecycle. Both actions and their reviewer ID
   are recorded in the audit trail.
5. Open the **Audit Explorer** (`/audit`) — the integrity badge reads
   `VALID`. Hand-edit one line of `data/audit-log.jsonl` (e.g. change an
   `amlSnapshot.score`) and click **Re-verify Chain** — it flips to
   `TAMPERED` with the exact sequence number where the chain broke.
6. Click **Export to Auditor** → **CSV** or **PDF** — the download includes
   every trace with its hash; the export action is itself logged as an
   `AUDIT_EXPORTED` event.

## Key design decisions

- **Canonical serialization for hashing** — every hash is computed over a
  recursively key-sorted, whitespace-free JSON encoding
  (`lib/audit/canonicalize.ts`). Hash creation and verification both go
  through this function; this is the single most common source of "why
  doesn't my hash chain verify" bugs in systems like this.
- **Serialized writes** — both the audit log and the transaction store queue
  writes through an in-process promise chain, so the sequence counter and
  hash chain stay gap-free under concurrent requests instead of racing.
- **`FLAGGED` / `REJECTED` states** were added beyond the three statuses in
  the original brief (`Initiated`, `AML-Validated`, `Settled`), because the
  Exception Queue needs a state that routes transactions into it, and a
  maker-checker flow needs a terminal rejection state.
- **`pdfkit` and Next.js bundling** — pdfkit reads its `.afm` font metrics
  from disk at runtime; webpack's server bundle doesn't carry non-JS assets
  along by default. It's marked `serverExternalPackages` in
  `next.config.ts` so Next resolves it directly from `node_modules` (and,
  in the standalone Docker build, so Next's output-file-tracing correctly
  copies the font files into the runtime image).

## Project structure

```
src/
  app/
    page.tsx                 Treasury Dashboard
    exceptions/page.tsx      Exception Queue
    audit/page.tsx           Audit Explorer
    api/
      transactions/          list, initiate
      transactions/[id]/     detail, resolve (maker-checker)
      audit/                 list/search, verify, export (CSV/PDF)
  lib/
    types/                   Transaction & AuditTrace schemas
    orchestrator/
      stateMachine.ts          legal transition rules
      amlAgent.ts              mock AML scoring rules
      settlementEngine.ts      orchestrates initiate → AML check → settle
      transactionStore.ts      dispatcher: file backend vs. Redis backend
      transactionStore.file.ts local dev / Docker persistence
      transactionStore.kv.ts   Vercel (Upstash Redis) persistence
      validation.ts            request-boundary input validation
    audit/
      hashTrace.ts             hash function + genesis hash (shared)
      canonicalize.ts          canonical JSON serialization for hashing
      chainVerify.ts           chain-walk verification logic (shared)
      auditWriter.ts           dispatcher: file backend vs. Redis backend
      auditWriter.file.ts      local dev / Docker append-only log
      auditWriter.kv.ts        Vercel (Upstash Redis) append-only log
      auditStore.ts            vector-store-shaped search(query) interface
      exporter.ts              CSV / PDF generation
    kv/
      client.ts                picks file vs. Redis based on env vars
    seed.ts                   deterministic demo data generator
  components/
    dashboard/                SettlementTable, StatusBadge, MetricsRow, InitiateTransactionForm
    exceptions/                ExceptionCard, ResolveModal
    audit/                     TraceTimeline, ChainIntegrityBadge, ExportButton
    ui/                        GlassPanel, NavBar
```

See [`INTERN_GUIDE.md`](./INTERN_GUIDE.md) for a walkthrough of what each
piece does and why, use cases per screen, and common tasks.
