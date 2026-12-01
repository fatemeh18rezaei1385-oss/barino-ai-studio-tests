# ADR-0004: Money Representation, Cheque Lifecycle, and Double-Entry Ledger

- **Status:** Accepted
- **Date:** 2026-11-17
- **Supersedes:** ADR-0004 (timezone model) — time handling moved to ADR-0006.

## Context

The platform records post-dated cheques, applies them to receivables, and settles carriers. Money
errors are not recoverable by an apology: they damage trust and may create legal exposure. Cheques
have a long, failure-prone lifecycle (deposit, clear, bounce, represent, return, legal action), and
the same cheque may back several shipments partially.

Floating-point money and mutable totals are unacceptable.

## Decision

### Money

- All amounts are **integer IRR (Rial)** stored in `BIGINT`/`NUMERIC(18,0)`.
- Currency is an explicit column even though only `IRR` is enabled.
- Toman is a display-only conversion (`10 Rial = 1 Toman`) and is never persisted.
- Clients submit integer strings; no floating-point arithmetic at any boundary.

### Cheque lifecycle

Statuses: `REGISTERED`, `IN_COLLECTION`, `CLEARED`, `BOUNCED`, `REPRESENTED`, `RETURNED`,
`LEGAL_ACTION`, `SETTLED`, `CANCELLED`.

Legal transitions only:

```text
REGISTERED     → IN_COLLECTION | CANCELLED
IN_COLLECTION  → CLEARED | BOUNCED
BOUNCED        → REPRESENTED | RETURNED | LEGAL_ACTION
REPRESENTED    → CLEARED | BOUNCED | RETURNED
CLEARED        → SETTLED
TERMINAL        = SETTLED | RETURNED | CANCELLED
```

- Transitions are conditional updates on the expected current status, returning `409` on conflict.
- Every transition writes an immutable `ChequeEvent` with actor, timestamp, source, reason (required
  for bounce/return/cancel), and external reference.
- A cheque is **not cash** until `CLEARED`.
- A bounce releases active allocations and reopens receivables atomically.

### Allocations

- `cheque.allocated_amount` is guarded by a check constraint (`0 ≤ allocated_amount ≤ amount`).
- Allocation performs `UPDATE ... SET allocated_amount = allocated_amount + :x WHERE id = :id AND
  allocated_amount + :x <= amount` under a row lock; zero rows means a conflict.
- One allocation per `(cheque_id, receivable_id)`; releases are compensating updates.

### Ledger

- Double-entry `LedgerTransaction` + `LedgerLine`; debits equal credits, enforced in the application
  and validated by a reconciliation job.
- Suggested accounts: `RECEIVABLE`, `CASH`, `BANK_IN_TRANSIT`, `BOUNCED_RECEIVABLE`,
  `CARRIER_PAYABLE`, `REVENUE`, `FEES`, `WRITE_OFF`.
- No hard deletes. Corrections are reversals referencing the original transaction.
- Settlement statements are immutable once issued.

## Consequences

- Financial features require PostgreSQL concurrency tests, not only SQLite.
- Cheque operations are serialized per cheque; throughput is bounded by row-level contention, which
  is acceptable at expected volumes.
- Reporting reads projections derived from the ledger, never mutable aggregates.
- Legal retention periods must be confirmed; the schema is built for append-only retention.
- Bank inquiry data is advisory only and cannot transition a cheque to `CLEARED` by itself.
