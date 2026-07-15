# Intern Guide — Stablecoin Treasury Orchestrator

Welcome. This document is the "explain it like I just joined" guide to this
project — what it does, who would actually use each screen, how the pieces
fit together, and how to make a change without breaking something you don't
understand yet.

If you want the terser reference version, see [`README.md`](./README.md)
(setup commands, deploy steps) and [`BUILD_GUIDE.md`](./BUILD_GUIDE.md) (the
original architecture spec this was built from, plus an addendum on why a
second storage backend got added later).

**Live demo:** https://stablecoin-orchestrator-alpha.vercel.app

---

## 1. What is this, in one paragraph?

It's a mock "treasury desk" for a bank that wants to move money in and out of
a stablecoin (think: converting USD in a bank account into USDC, or back).
Every movement goes through a fixed pipeline — initiated, checked for
suspicious activity, either settled or sent to a human for review — and
every step of that pipeline is written to a tamper-evident log that an
auditor can later verify wasn't altered. There's no real money and no real
blockchain here; it's a faithful simulation of the *workflow* a real system
like this would need, which is the part that's actually hard to get right.

## 2. Why does it exist?

This is a portfolio project, not a production system. The point was to build
something that would hold up to scrutiny from someone who reviews bank
systems for a living — the kind of person who asks "how do you know this
audit log wasn't edited after the fact?" and expects a real answer, not
"we trust the database." That's why the audit trail is hash-chained instead
of just being a log table, and why the AML flow has an actual maker-checker
step instead of a single auto-approve button.

## 3. The three jobs this software does

Everything in the codebase exists to serve one of these three jobs. If
you're trying to figure out where a piece of logic belongs, ask which job
it's doing.

1. **Move a position through a fixed set of states, correctly.**
   A transaction can only go `INITIATED → AML_VALIDATED/FLAGGED →
   SETTLED/REJECTED` — never backwards, never skipping a step. This is
   `lib/orchestrator/stateMachine.ts`.
2. **Catch risky-looking movements and force a human to sign off.**
   A scoring agent flags anything over a risk threshold; a named reviewer
   has to approve or reject it before it can continue. This is
   `lib/orchestrator/amlAgent.ts` plus the Exception Queue UI.
3. **Prove, after the fact, that nobody tampered with the record.**
   Every state change writes a SHA-256 hash-chained entry to an append-only
   log, and that chain can be independently re-verified at any time. This is
   `lib/audit/*`.

## 4. Use cases — who uses which screen

| Screen | Who | What they do there |
|---|---|---|
| **Treasury Dashboard** (`/`) | Treasury operations | Watch settlement status across every counterparty in real time; initiate a new MINT (fiat→stablecoin) or BURN (stablecoin→fiat) transaction |
| **Exception Queue** (`/exceptions`) | AML / Compliance reviewer | See transactions the AML agent flagged, with the specific rules that fired and the risk score; approve (with a note) to let it continue settling, or reject to end it |
| **Audit Explorer** (`/audit`) | Auditor / regulator | Verify the entire audit trail hasn't been tampered with (one click); search/filter every event; export the full trail as CSV or PDF for an external audit |
| **All the API routes** (`/api/*`) | Any of the above, or another system | Everything the UI does is also a plain REST endpoint — see §7 |

If you're asked "what would a bank actually use this for," the honest
answer is: this demonstrates the *workflow and controls layer* a real
digital-asset settlement system needs (state discipline, AML gating,
immutable audit), not a production payments engine. It's the pattern, not
the plumbing to a real ledger or a real blockchain.

## 5. Core concepts, explained

### The settlement state machine
```
INITIATED ──► AML_VALIDATED ──► SETTLED
     │
     └──► FLAGGED ──► AML_VALIDATED (approved) ──► SETTLED
                  └──► REJECTED (terminal)
```
`stateMachine.ts` holds a table of which transitions are legal and throws
(`IllegalTransitionError`) if anything tries to skip a step or go backwards.
Every other file that changes a transaction's status goes through this —
nothing mutates `status` directly.

### The mock AML agent
`amlAgent.ts` scores a transaction 0–100 against five rules (sanctioned
jurisdiction, large amount, velocity — too many transactions from the same
entity in 24h, brand-new counterparty, suspiciously round amount). Score
≥ 70 → `FLAGGED`. This is intentionally simple (no ML, no real sanctions
list) — the point is the *architecture* of "a scoring step exists and its
output drives a state transition," which is what a real AML integration
would slot into.

### The hash-chained audit log — why this is the interesting part
Every time a transaction's status changes, a record is appended:
```
{ sequence, timestamp, event, previousStatus, newStatus,
  amlSnapshot, actor, previousTraceHash, traceHash }
```
`traceHash` is `SHA256(everything above except traceHash itself)`, and
`previousTraceHash` is literally the prior record's `traceHash`. That means
each record cryptographically depends on the one before it — like a mini
blockchain. If you edit *any* historical record, its hash no longer matches
what a fresh computation produces, and every record after it points to a
hash that no longer exists in the chain. `verifyChain()` re-walks the whole
thing and reports exactly which record broke.

Two details matter more than they look like they should:
- **Canonical serialization** (`canonicalize.ts`): hashing has to happen over
  a byte-for-byte identical representation every time (sorted keys, no
  whitespace), or the same logical record hashes differently depending on
  how it happened to be serialized. This is the #1 way these systems break.
- **A gap-free sequence number**: if record #47 is simply *missing* (not
  edited, just deleted), that's tampering too — the sequence check catches
  that even though the hash chain around the gap might otherwise look fine.

### Maker-checker
A `FLAGGED` transaction can't resolve itself. `resolveException()` requires
a `reviewerId` and a `note`, both of which get written into the audit trail
alongside the decision — so an auditor can later see not just *that* a
transaction was cleared, but *who* cleared it and *why*.

### Two storage backends (this is the part that bit us in production)
`transactionStore.ts` and `auditWriter.ts` are thin dispatchers that pick a
backend at call time:
- **File-based** (`*.file.ts`) — JSON/JSONL files under `data/`. Used for
  local dev and Docker, which are both long-running processes with a real
  disk.
- **Redis-based** (`*.kv.ts`) — Upstash Redis. Used on Vercel, because
  serverless functions **do not share a persistent disk across requests**.
  We actually deployed this without Redis configured first, and the live
  dashboard just... showed nothing, with no error. That's the lesson worth
  internalizing: serverless platforms silently break code that assumes a
  local filesystem persists between requests. See `lib/kv/client.ts` for
  how the backend choice is made (presence of Redis env vars), and the
  README's "Deploying to Vercel" section for the actual incident.

### Why `after()` instead of `setTimeout()` for the simulated delay
The dashboard shows a transaction moving through states over a few seconds
(simulated settlement latency) rather than jumping instantly, which is
scheduled with `setTimeout` in `settlementEngine.ts`. On a normal server
that's fine — the process just keeps running. On Vercel, a serverless
function *can* be frozen the instant it sends its HTTP response, before a
bare `setTimeout` callback ever fires. `next/server`'s `after()` tells the
platform "don't freeze this until the following also finishes," which is
what makes the delayed AML-check/settlement steps actually reliable there.

## 6. Codebase map

```
src/
  app/
    page.tsx                    Treasury Dashboard
    exceptions/page.tsx         Exception Queue
    audit/page.tsx              Audit Explorer
    api/
      transactions/route.ts             list all, initiate new
      transactions/[id]/route.ts        get one
      transactions/[id]/resolve/route.ts  approve/reject an exception
      audit/route.ts                    list/search traces
      audit/verify/route.ts             chain integrity check
      audit/export/route.ts             CSV/PDF export

  lib/
    types/
      transaction.ts            Transaction shape (the thing being settled)
      audit.ts                  AuditTrace shape (the log entry)

    orchestrator/
      stateMachine.ts           legal transition table — start here to
                                 understand the lifecycle
      amlAgent.ts                the 5 scoring rules — start here to
                                 understand what gets flagged
      settlementEngine.ts        ties it together: initiate → schedule AML
                                 check → schedule settlement; also handles
                                 exception resolution
      transactionStore.ts        dispatcher (file vs Redis)
      transactionStore.file.ts   local dev / Docker implementation
      transactionStore.kv.ts     Vercel implementation
      validation.ts              checks the POST /api/transactions body

    audit/
      hashTrace.ts               the actual hash function + genesis hash
      canonicalize.ts            the "sort keys, no whitespace" serializer
                                 hashTrace depends on
      chainVerify.ts             the walk-the-chain-and-check logic, shared
                                 by both backends
      auditWriter.ts             dispatcher (file vs Redis)
      auditWriter.file.ts        local dev / Docker implementation
      auditWriter.kv.ts          Vercel implementation
      auditStore.ts              search/filter over the trace log
      exporter.ts                 CSV and PDF generation

    kv/
      client.ts                  decides file-vs-Redis based on env vars

    seed.ts                      generates 25 realistic demo transactions
                                 by driving the *real* engine code (not
                                 hand-written JSON), so seeded data is
                                 always internally consistent

  components/
    dashboard/     SettlementTable, StatusBadge, MetricsRow,
                   InitiateTransactionForm
    exceptions/    ExceptionCard, ResolveModal
    audit/         TraceTimeline, ChainIntegrityBadge, ExportButton
    ui/            GlassPanel, NavBar
```

**Rule of thumb for where to look:** if it's about *what states exist and
what's legal*, look in `orchestrator/`. If it's about *proving nothing was
tampered with*, look in `audit/`. If it's about *which backend is talking to
disk vs. Redis*, look at the `.file.ts` / `.kv.ts` split and `kv/client.ts`.

## 7. Running it

```bash
npm install
npm run seed   # populates data/transactions.json and data/audit-log.jsonl
npm run dev    # http://localhost:3000
```

Docker and Vercel deployment steps are in the README — this project already
has a live Vercel deployment with real (Redis-backed) data, so you likely
won't need to redeploy it, just run it locally to make changes.

## 8. Things you might be asked to do

**Add a new AML rule.** Edit `amlAgent.ts` — add a rule to the scoring list
in `runAmlCheck()` with a name and a point value. Nothing else needs to
change; the audit trail and Exception Queue automatically pick up whatever
`rulesTriggered` comes back.

**Add a new settlement status.** Update the `SettlementStatus` union in
`lib/types/transaction.ts`, then add its legal transitions to the table in
`stateMachine.ts`. Grep for `SettlementStatus` to find every place that
switches on status (UI badges, exports) and needs a case for the new one.

**Add a new dashboard metric.** `components/dashboard/MetricsRow.tsx` — it's
just deriving numbers from the `transactions` array already being fetched;
add another `<Metric>` there.

**"The live demo shows stale/empty data."** Check which backend is active —
if Redis env vars aren't set on the deployment, it silently falls back to
the file backend (which doesn't persist on Vercel). See README →
"Deploying to Vercel". To reset demo data on either backend, run
`npm run seed` with the right env vars loaded (local `.env` for file
backend, `vercel env pull` output for the live Redis instance).

**"Something's broken and I don't know why."** Start at
`GET /api/audit/verify` — if the chain is `VALID` but the UI looks wrong,
it's a UI/fetch bug. If it's `TAMPERED` or `EMPTY` unexpectedly, the problem
is in the storage layer. For the live deployment, `vercel logs <url>` shows
runtime errors from the actual serverless functions.

## 9. Glossary

- **Mint / Burn** — creating stablecoin from fiat (mint) vs. converting
  stablecoin back to fiat (burn). Just naming for the two transaction
  directions here.
- **LEI (Legal Entity Identifier)** — a real-world 20-character code that
  uniquely identifies a legal entity in financial transactions. Mocked here
  (`seed.ts` generates fake-but-plausible ones), but the field exists
  because a real system would need it.
- **Maker-checker** — a control where the person who takes an action (or
  the system that flags something) can't be the same person/process that
  approves it. Standard in finance; here it's the reviewer approving/
  rejecting a flagged transaction.
- **SOX (Sarbanes-Oxley)** — US law requiring, among other things, reliable
  audit trails for financial reporting. The "export to auditor" feature and
  the immutability guarantees are built to gesture at what a SOX-style audit
  would actually want to see.
- **Canonicalization** — converting data into one single, deterministic
  representation before hashing it, so the same logical content always
  produces the same hash regardless of how it was originally formatted.
- **Hash chain** — a sequence of records where each one embeds the hash of
  the one before it, so altering any record invalidates every hash after it.
