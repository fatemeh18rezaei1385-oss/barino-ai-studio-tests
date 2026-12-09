# Delivery Roadmap

This roadmap proposes an incremental path from an empty repository to a production-ready cargo
delivery and settlement platform. It is a sequencing recommendation, not authorization to skip
feature SPEC/PLAN approval.

The product is only useful when a shipment can be priced, moved, proven delivered, and settled. The
ordering below protects that chain: identity → parties → pricing → shipment → dispatch → proof →
finance → operations → hardening.

## Phase 0 — Engineering foundation

**Tasks:** F-001  
**Outcome:** reproducible development environment and quality gates.

- Repository layout; frontend and backend bootstraps.
- Formatting, linting, type checking, test runners (Vitest, pytest, Playwright).
- CI pipeline; dependency and secret scanning.
- Environment configuration; SQLite local DB; PostgreSQL service for integration tests.
- Alembic baseline, health/readiness endpoints, request-ID middleware.
- Object-storage adapter with a local filesystem stub.
- Initial ADRs (0001, 0002, 0006).

**Exit gate:** a clean clone can run frontend and backend and pass baseline checks with documented
steps.

## Phase 1 — Identity and access control

**Tasks:** F-002, F-003  
**Outcome:** secure accounts, verified mobiles, and role boundaries.

- Registration for shipper and carrier, OTP verification, login/logout, password reset.
- Session strategy, CSRF, lockout, rate limiting.
- Role and permission model; object-level authorization tests.
- Account states and terms acceptance.

**Exit gate:** role and ownership tests prove users cannot read other parties' shipments, evidence,
or financial data.

## Phase 2 — Parties, KYC, and addresses

**Tasks:** F-004, F-005  
**Outcome:** trustworthy participants.

- Shipper profile, saved addresses, contacts.
- Carrier KYC upload, review workflow, rejection reasons.
- Vehicle registry, insurance expiry, document retention.
- Operator approval screen (minimal) and audit entries.

**Exit gate:** an unapproved carrier cannot accept assignments; expired documents block acceptance.

## Phase 3 — Pricing and shipment creation

**Tasks:** F-006, F-007  
**Outcome:** a priced shipment exists and can be tracked internally.

- Service areas, tariff versions, volumetric/chargeable weight, insurance fee.
- Quote generation with validity and breakdown.
- Shipment aggregate, stops, cargo items, pricing snapshot.
- Explicit state machine and append-only events.

**Exit gate:** a shipper can create a shipment with an immutable price snapshot and see it in
`AWAITING_CARRIER`.

## Phase 4 — Dispatch and carrier workflow

**Tasks:** F-008, F-009  
**Outcome:** cargo is assigned and moved.

- Offer generation, expiry, acceptance/decline.
- Concurrency-safe acceptance and reassignment.
- Pickup and milestone updates; exception reason codes.
- Public tracking token and shipment timeline.

**Exit gate:** concurrent accepts yield exactly one assignment; the shipper sees live milestones.

## Phase 5 — Proof of delivery

**Tasks:** F-010, F-017  
**Outcome:** delivery is provable.

- Recipient OTP verification bound to shipment.
- Signature canvas, signer identity, photos, optional consent-based geo.
- Canonical manifest and SHA-256 seal; immutable proof and amendments.
- Receipt PDF and signed download links.
- Accountless recipient signing portal.
- Paper-POD fallback with operator verification.

**Exit gate:** no path marks a shipment `DELIVERED` without a sealed proof or a verified paper POD;
duplicate submissions are idempotent.

## Phase 6 — Cheque management and settlement

**Tasks:** F-011, F-012  
**Outcome:** money is traceable.

- Cheque registry, duplicate serial protection, images, drawer data.
- State machine with reasons and events.
- Allocation invariant and bounce reopening.
- Double-entry ledger, receivables, carrier settlement statements.
- Cheque desk views and due-date reminders.

**Exit gate:** allocation cannot exceed the cheque amount under concurrency; bounces reopen
receivables; the ledger always balances.

## Phase 7 — Notifications and operations console

**Tasks:** F-014, F-015  
**Outcome:** the platform is operable.

- Outbox worker, SMS templates, delivery reports, recipient links.
- Shipment, POD, and cheque notifications.
- Dispatch board, exception queue, POD review, cheque desk.
- Audit log explorer; privileged action reasons.

**Exit gate:** notification failures never corrupt business state; every privileged action is
auditable.

## Phase 8 — Disputes and reporting

**Tasks:** F-013, F-016  
**Outcome:** conflicts and performance are manageable.

- Dispute intake, evidence attachment, decisions, compensation records.
- Delivery SLA, carrier performance, cheque ageing, revenue reports.
- Audited CSV exports.

**Exit gate:** a disputed shipment keeps its original evidence while amendments and decisions are
traceable.

## Phase 9 — Offline and integrations

**Tasks:** F-018, F-019  
**Outcome:** field reliability and external automation.

- Driver PWA caching, offline proof queue, background sync.
- Bank cheque inquiry adapter with advisory snapshots.
- Payment gateway with idempotent webhooks.
- Maps/geocoding for distance and address validation.

Each integration requires a dedicated SPEC, PLAN, threat review, adapter contract, and ADR.

**Exit gate:** offline capture reconciles without duplicates; every external callback is
authenticated, idempotent, and replay-safe.

## Phase 10 — Production readiness

**Tasks:** F-020  
**Outcome:** deployable and supportable service.

- Security review and dependency scanning.
- Load/performance testing including POD upload and cheque desk queries.
- PostgreSQL migration validation and backup/restore drill.
- Monitoring, alerting, incident and rollback runbooks.
- Privacy, terms, retention, and legal review (including e-signature claims).

**Release gate:** all P0 tasks Done, no unresolved critical security or data-integrity issues,
restore drill successful, and product decisions resolved.

## Cross-cutting release gates

| Gate | Requirement |
|---|---|
| Evidence gate | No `DELIVERED` without sealed POD or verified paper POD. |
| Financial gate | Ledger balances; no overallocation; no hard deletes. |
| Concurrency gate | PostgreSQL suites pass for assignment, POD finalize, and cheque allocation. |
| Privacy gate | Sensitive evidence access is authorized, signed-URL scoped, and audited. |
| Operability gate | Stuck shipments, due cheques, and failed notifications produce alerts. |
