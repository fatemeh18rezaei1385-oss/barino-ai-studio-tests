# Software Architecture Document (SAD)

**Product:** Barino — Cargo Delivery & Cheque Settlement Platform  
**Status:** Architecture baseline  
**Version:** 2.0  
**Date:** 2026-11-17

## 1. Purpose and scope

This document describes the logical, data, and deployment architecture of Barino. It establishes
the module boundaries, the delivery-evidence model, the cheque/settlement model, the consistency
strategy, and the rules for evolving the system.

The first release is a modular monolith serving shippers, carriers, recipients, operations, finance,
and administrators. Microservices are not a first-release requirement.

## 2. Architecture drivers

1. **Evidence integrity.** A delivery is only as trustworthy as its proof. Proof must be complete,
   sealed, immutable, and independently verifiable.
2. **Financial correctness.** Cheque state and allocations must be auditable and concurrency-safe;
   the ledger must always balance.
3. **Assignment correctness.** Two carriers must never both win the same shipment.
4. **Field usability.** Carriers work on phones, sometimes without connectivity; recipient signing
   must work without an account.
5. **Privacy.** Signatures, national IDs, KYC documents, and cheque images are high-sensitivity
   data with strict access control.
6. **Iterative delivery.** TDD, documented feature specs, and reversible migrations.
7. **Local development speed** with SQLite, while PostgreSQL remains the production source of truth.

## 3. Technology baseline

| Concern | Choice | Notes |
|---|---|---|
| Frontend | Vue 3 + TypeScript + Vite | Composition API, Vue Router, Pinia |
| UI language | Persian, RTL-first | Design tokens, mobile-first |
| Signature capture | HTML canvas + Pointer Events | Device-pixel-ratio aware, paper fallback |
| Backend | FastAPI + Python 3.12+ | Versioned REST API |
| Validation | Pydantic v2 | Request/response contracts |
| ORM | SQLAlchemy 2.x | Typed mappings, explicit transactions |
| Migrations | Alembic | All schema changes versioned |
| Local DB | SQLite | Development and portable tests only |
| Production DB | PostgreSQL 16+ | Authoritative for locking and constraints |
| Backend tests | pytest | Unit, integration, contract, concurrency |
| Frontend tests | Vitest + Vue Test Utils | Component, composable, validation tests |
| E2E | Playwright | Critical journeys including POD |
| API contract | OpenAPI | FastAPI-generated, reviewed |
| Object storage | S3-compatible private bucket | Evidence and KYC files |
| SMS | Provider adapter | OTP and event notifications |
| Background work | Outbox table + worker | Notifications, reminders, bank jobs |
| Cache/broker | Not required initially | Add only for measured need |

Suggested frontend libraries (subject to dependency review): a maintained Jalali date picker, a
signature-pad library only if it satisfies the evidence requirements, and no client-side money
arithmetic library unless it preserves integers.

## 4. Architectural style

### 4.1 Modular monolith

One backend application and one primary relational database, divided into domain modules with
explicit boundaries. Cross-module interaction happens through application services and domain
events recorded in the outbox — not by reaching into another module's tables.

### 4.2 Backend layers

- **API layer:** FastAPI routers, authentication dependencies, parsing, serialization, status codes.
- **Application layer:** use cases, orchestration, transaction boundaries, authorization.
- **Domain layer:** entities, value objects, state machines, invariants (shipment, POD, cheque,
  ledger).
- **Infrastructure layer:** SQLAlchemy repositories, object storage, SMS, bank, payment, maps,
  worker.

Domain modules must not import FastAPI or vendor SDKs. Infrastructure implements interfaces required
by the application/domain layers.

### 4.3 Repository structure

```text
/
├── AGENTS.md
├── Task-List.md
├── README.md
├── frontend/
│   ├── src/
│   │   ├── app/                 # bootstrap, layouts, providers
│   │   ├── router/
│   │   ├── modules/             # auth, shipments, cheques (feature modules)
│   │   ├── components/          # shared UI components
│   │   ├── composables/
│   │   ├── domain/              # validation, money, phone, jalali helpers
│   │   ├── services/api/        # typed API clients
│   │   ├── stores/
│   │   ├── styles/              # tokens, base, RTL
│   │   └── views/
│   └── tests/
├── backend/
│   ├── app/
│   │   ├── api/v1/
│   │   ├── core/                # config, security, errors, ids, clock
│   │   ├── modules/
│   │   │   ├── identity/
│   │   │   ├── parties/         # shippers, carriers, vehicles, KYC
│   │   │   ├── catalog/         # tariffs, service areas, holidays
│   │   │   ├── shipments/
│   │   │   ├── dispatch/
│   │   │   ├── tracking/
│   │   │   ├── evidence/        # files, signatures, POD
│   │   │   ├── finance/         # cheques, receivables, ledger
│   │   │   ├── disputes/
│   │   │   ├── notifications/
│   │   │   └── admin/
│   │   ├── infrastructure/
│   │   └── main.py
│   ├── migrations/
│   └── tests/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SRS.md
│   ├── ROADMAP.md
│   ├── DOMAIN-GLOSSARY.md
│   ├── adr/
│   ├── features/
│   └── templates/
├── infra/
└── .github/workflows/
```

## 5. Context and main components

```text
Shipper web        Carrier mobile web        Recipient signing page        Ops/Finance/Admin
     |                    |                          |                            |
     +--------------------+--------------------------+----------------------------+
                                       |
                                 Vue 3 SPA (RTL, Persian)
                                       |
                                  HTTPS / REST
                                       |
                                   FastAPI
     +----------------+----------------+----------------+----------------+----------------+
     |                |                |                |                |                |
 Identity         Parties          Catalog          Shipments        Evidence          Finance
   |                |                |                |                |                |
 Accounts         KYC/vehicles    Tariffs          State machine     Files            Cheques
 Roles            Addresses       Service areas    Assignments       Signatures       Allocations
 Sessions         Documents       Holidays         Events            POD manifest     Ledger
     |                |                |                |                |                |
     +----------------+----------------+--------+-------+----------------+----------------+
                                                 |
                                        SQLAlchemy / Unit of Work
                                                 |
                                     PostgreSQL (prod) / SQLite (local)
                                                 |
                                       Outbox + Background worker
                                      |          |           |          |
                                    SMS      Object store   Bank*     Payment*
```

`*` Adapter-based; enabled only when the corresponding feature is approved.

## 6. Domain model overview

### 6.1 Identity and parties

- **Account:** mobile (unique, canonical), email (optional), password hash, status, locale, created
  at, last login, terms acceptance reference.
- **Role / Permission:** `SHIPPER`, `CARRIER`, `DRIVER`, `OPERATOR`, `FINANCE`, `ADMIN`. A user may
  hold several roles; authorization combines role and resource ownership.
- **Session:** hashed refresh token, device metadata, expiry, revocation timestamp.
- **OtpChallenge:** hashed code, purpose, target, attempts, expiry, consumed at.
- **ShipperProfile / CarrierProfile:** display name, legal name, national ID (encrypted), contact
  details, approval state.
- **Vehicle:** plate, type, capacity, dimensions, insurance expiry, documents.
- **CarrierDocument:** type, object key, hash, expiry, review state, reviewer, reason.
- **Address:** label, province, city, street, postal code, coordinates, contact, instructions.

### 6.2 Catalog

- **ServiceArea:** province/city/polygon served, active dates.
- **Tariff / TariffVersion:** route or zone rule, base fee, per-km, per-kg, volumetric divisor,
  service-level multiplier, insurance rate, effective window. Versions are immutable; edits create
  a new version.
- **Holiday:** Tehran business-day calendar entries.
- **Quote:** immutable priced offer with breakdown and expiry.

### 6.3 Shipments and dispatch

- **Shipment:** shipper, service level, payment terms, pricing snapshot, tracking token, status,
  created/updated, cancellation reason.
- **ShipmentStop:** ordered sequence, type (`PICKUP`, `INTERMEDIATE`, `DELIVERY`), address snapshot,
  time window, contact.
- **CargoItem:** description, quantity, actual weight, dimensions, declared value, package type.
- **ShipmentEvent:** append-only transition log (actor, from, to, reason, metadata, correlation ID).
- **AssignmentOffer:** carrier, expiry, payout snapshot, status (`OFFERED`, `ACCEPTED`, `DECLINED`,
  `EXPIRED`, `WITHDRAWN`).
- **Assignment:** active link between a shipment leg and a carrier/vehicle, with acceptance instant
  and end reason.

### 6.4 Evidence

- **DeliveryProof:** shipment, client proof ID, signer name, relation, national ID (encrypted or last
  four), signed-at, device ID, app version, timezone offset, OTP verification reference, manifest
  hash, status (`FINAL`, `SUPERSEDED`, `UNDER_REVIEW`), superseded-by.
- **SignatureArtifact:** object key, SHA-256, MIME, width/height, capture metadata.
- **EvidenceFile:** photos, paper POD scans, pickup photos; object key, hash, size, type, purpose.
- **RecipientVerification:** shipment, mobile, challenge reference, verified-at, method (`OTP`,
  `OPERATOR_OVERRIDE`), actor.
- **ProofAmendment:** original proof, reason, actor, new proof reference.

### 6.5 Finance

- **Cheque:** serial (unique per bank), bank, branch, IBAN (encrypted), drawer name and national ID
  (encrypted), amount (IRR), issue date, due date, status, source, images, allocated amount.
- **ChequeEvent:** append-only transitions with actor, reason, source, external reference.
- **Receivable:** shipment or invoice reference, amount, paid amount, status.
- **ChequeAllocation:** cheque, receivable, amount, status (`ACTIVE`, `RELEASED`), created/released
  by and at.
- **LedgerTransaction / LedgerLine:** double-entry records; each transaction balances.
- **SettlementStatement:** immutable carrier settlement with period, lines, totals, issued at.
- **ChequeInquiry:** advisory bank snapshot with source reference and fetched-at.

### 6.6 Operations

- **Dispute / DisputeMessage:** shipment, category, claimant, evidence references, state, decision.
- **Notification / OutboxMessage:** queued side effects with attempts and delivery state.
- **AuditLog:** actor, action, target type/id, reason, before/after redacted summary, correlation ID.

Use explicit foreign keys, check constraints, partial unique indexes, and soft deactivation for
referenced records.

## 7. Identity and authorization

Role-based access control plus object-level ownership.

- **Shipper:** own profile, addresses, shipments, receipts, invoices.
- **Carrier / Driver:** own profile and documents; shipments currently assigned or offered to them.
- **Recipient:** only the specific shipment bound to a valid signing token and OTP session.
- **Operator:** dispatch and exception scope; no access to full cheque banking data by default.
- **Finance:** cheque and ledger scope; no shipment editing.
- **Admin:** configuration and role management; every action audited.

A role alone is never sufficient: every repository lookup is scoped by ownership, assignment, or an
explicit permission check. See ADR-0002.

Authentication strategy: secure HttpOnly, SameSite cookies for the browser session plus CSRF
protection; short-lived access context and revocation support. Long-lived bearer tokens in
`localStorage` are prohibited. The identity SPEC finalizes the session design.

## 8. Shipment lifecycle and dispatch consistency

### 8.1 State machine

```text
DRAFT
  └─(submit, quote valid, payment ok)→ AWAITING_CARRIER
        ├─(offer accepted)→ ASSIGNED
        │      ├─(pickup confirmed)→ PICKED_UP
        │      │      ├─(in transit)→ IN_TRANSIT
        │      │      │      ├─(delivery proof)→ DELIVERED
        │      │      │      └─(failed attempt)→ DELIVERY_FAILED ─(retry)→ ASSIGNED
        │      │      └─(return initiated)→ RETURNED
        │      └─(cancel with policy)→ CANCELLED
        └─(cancel)→ CANCELLED
```

Rules:

- Transitions are declared in one transition table in the domain layer; the API cannot set status
  directly.
- Every transition writes a `ShipmentEvent` in the same transaction.
- `DELIVERED` is produced only by the delivery use case; there is no generic status endpoint.
- `CANCELLED` after pickup requires an operator override with a reason.

### 8.2 Assignment concurrency

Acceptance is a single conditional update:

```sql
UPDATE assignment_offers
   SET status = 'ACCEPTED', accepted_at = now()
 WHERE id = :offer_id
   AND status = 'OFFERED'
   AND expires_at > now();
```

If zero rows are affected, return `409 OFFER_NOT_AVAILABLE`. A partial unique index on
`assignments (shipment_leg_id) WHERE status = 'ACTIVE'` guarantees one active assignment even if
two different offers are accepted concurrently. An offer acceptance and assignment creation occur
in the same transaction. See ADR-0005.

### 8.3 Idempotency

`Idempotency-Key` per shipper scoped to the endpoint, stored with request hash and response
reference. Replays return the original result. Shipment creation and offer acceptance both require
it.

## 9. Proof-of-delivery architecture

### 9.1 Capture

1. Carrier (or recipient portal) opens the POD flow for a shipment.
2. Recipient mobile is verified by OTP; the challenge is bound to shipment and recipient.
3. Carrier enters signer name and relation, captures signature on canvas, optionally photos/geo.
4. Client generates `client_proof_id` (UUIDv4) once per attempt and reuses it on retries.
5. Files are uploaded to a pre-signed location or directly to the API for small signatures;
   the client reports SHA-256 per file.
6. Finalize call sends metadata + file hashes + `client_proof_id`.

### 9.2 Server finalization (single transaction)

1. Authorize the actor (assigned carrier, recipient portal session, or operator override).
2. Verify OTP challenge consumed and bound to the shipment recipient.
3. Verify each uploaded object exists, size and content type are allowed, and recomputed hash
   matches the client-declared hash where feasible.
4. Build the canonical manifest: sorted keys, UTF-8, no insignificant whitespace, file hashes, and
   metadata. Compute SHA-256.
5. Insert `DeliveryProof` (unique on `(shipment_id, client_proof_id)`), attach artifacts, write
   `ShipmentEvent(DELIVERED)`, update the shipment, enqueue notifications — all atomically.
6. Return the proof ID, receipt URL (signed, expiring), and manifest hash.

A duplicate finalize with the same `client_proof_id` returns the existing proof. A different proof
for an already-delivered shipment is rejected unless an operator creates an amendment workflow.

### 9.3 Evidence storage

- Private bucket, server-side encryption, no public objects.
- Key layout: `evidence/{tenant}/{yyyy}/{mm}/{uuid}`; KYC uses `kyc/{tenant}/{yyyy}/{mm}/{uuid}`.
- Access is logged; signed URLs expire in minutes and are scoped to one object.
- Uploads are content-sniffed; executables and oversized files are rejected.
- Deleting evidence is not permitted through product APIs; retention jobs require legal approval and
  an audit trail.

See ADR-0003 and ADR-0007.

## 10. Finance architecture

### 10.1 Cheque state machine

```text
REGISTERED ──┬─(deposit)→ IN_COLLECTION ──┬─(bank cleared)→ CLEARED ─(settle)→ SETTLED
             │                            ├─(bounced)→ BOUNCED ─┬─(represent)→ REPRESENTED
             │                            │                     ├─(return)→ RETURNED
             │                            │                     └─(legal)→ LEGAL_ACTION
             └─(cancel before deposit)→ CANCELLED
```

Rules:

- Transitions are implemented as conditional updates with expected current status.
- `BOUNCED`, `RETURNED`, and `CANCELLED` require a reason.
- A bounce releases active allocations and reopens receivables in the same transaction.
- All transitions append to `ChequeEvent` with actor, source, and timestamp.

### 10.2 Allocation invariant

`cheque.allocated_amount` is a materialized total guarded by:

```sql
UPDATE cheques
   SET allocated_amount = allocated_amount + :amount
 WHERE id = :cheque_id
   AND status IN ('REGISTERED', 'IN_COLLECTION')
   AND allocated_amount + :amount <= amount;
```

Zero rows → `409 CHEQUE_ALLOCATION_EXCEEDED` or `409 CHEQUE_NOT_ALLOCATABLE`. The allocation row is
unique per `(cheque_id, receivable_id)`. Releasing is a compensating update, never a delete.

### 10.3 Ledger

- Double-entry: each `LedgerTransaction` has lines summing debits = credits.
- Accounts: `RECEIVABLE`, `CASH`, `BANK_IN_TRANSIT`, `BOUNCED_RECEIVABLE`, `CARRIER_PAYABLE`,
  `REVENUE`, `FEES`, `WRITE_OFF`.
- A registered cheque affects receivables only; `CLEARED` moves value to cash.
- Statements and exports are produced from ledger projections, never from mutable aggregates.
- Corrections are reversal transactions referencing the original.

### 10.4 Money and time

- IRR integer (`BIGINT`); PHP/JS clients must not perform arithmetic on large values.
- Instants stored as UTC `TIMESTAMPTZ`; business-day calculations use `Asia/Tehran` and the holiday
  table; Jalali rendering is client-side or server-side presentation only.

## 11. Database strategy

### 11.1 SQLite (local)

- Development default and fast portable tests.
- Foreign keys enabled per connection; migrations applied in development.
- Not valid for proving locking, partial unique index behavior, or concurrency invariants.

### 11.2 PostgreSQL (production)

- Required for production and all concurrency tests.
- Uses partial unique indexes, check constraints, `SELECT ... FOR UPDATE`, and (where justified)
  exclusion constraints.
- Connection pooling tuned to deployment; statement timeouts on public endpoints.
- Migrations validated against the previous release schema.

### 11.3 ORM and migrations

SQLAlchemy 2.x typed mappings; Alembic for all schema evolution. Never edit a released migration.
Generated migrations are reviewed for lock duration, backfills, and rollback safety.

## 12. API design

Base path `/api/v1`. Resource-oriented, explicit schemas, stable error codes.

Error envelope:

```json
{
  "error": {
    "code": "OFFER_NOT_AVAILABLE",
    "message": "این پیشنهاد دیگر قابل پذیرش نیست.",
    "fields": {"offer_id": "منقضی شده است"},
    "request_id": "req_01H..."
  }
}
```

Indicative endpoint groups:

- `/auth/register`, `/auth/login`, `/auth/logout`, `/auth/otp/request`, `/auth/otp/verify`,
  `/auth/password/reset/*`, `/users/me`
- `/shippers/me`, `/shippers/me/addresses`
- `/carriers/me`, `/carriers/me/vehicles`, `/carriers/me/documents`
- `/quotes`, `/shipments`, `/shipments/{id}`, `/shipments/{id}/events`,
  `/shipments/{id}/cancel`
- `/carrier/offers`, `/carrier/offers/{id}/accept`, `/carrier/offers/{id}/decline`
- `/carrier/shipments/{id}/pickup`, `/carrier/shipments/{id}/milestones`
- `/shipments/{id}/delivery-proofs` (`POST` finalize, `GET` list), `/delivery-proofs/{id}/receipt`
- `/public/tracking/{token}`, `/public/sign/{token}`
- `/cheques`, `/cheques/{id}`, `/cheques/{id}/transitions`, `/cheques/{id}/allocations`
- `/receivables`, `/settlements`
- `/admin/users`, `/admin/carriers/{id}/review`, `/admin/tariffs`, `/admin/audit-logs`

Exact contracts belong in feature SPECs.

## 13. Frontend architecture

- Vue 3 + TypeScript SPA organized by business module (`auth`, `shipments`, `cheques`, …).
- Typed API clients per module; a shared `http` client centralizes base URL, auth, CSRF, error
  mapping, and request IDs.
- Pinia stores only cross-cutting client state (session, notifications); server data is fetched per
  view with explicit loading/error states.
- Route guards improve UX only; authorization is always server-side.
- RTL layout with logical CSS properties (`margin-inline`, `inset-inline`) and a Persian type scale.
- Money input: normalize Persian/Arabic digits, strip separators, submit integer strings.
- Dates: Jalali display, ISO submission, explicit timezone label for business-day commitments.
- Signature canvas component: DPR scaling, pointer capture, clear/undo, accessible fallback.
- Every async view defines loading, empty, error, forbidden, conflict, and success states.

Implemented identity slice (F-002):

```text
frontend/src/
├── components/ui/        BaseButton, BaseInput, PasswordInput, BaseCheckbox, AppAlert
├── components/auth/      AuthLayout
├── domain/               validation, digits, password policy
├── router/               routes + guards
├── services/api/         http client, auth API, mock adapter
├── stores/               session store
└── views/auth/           LoginView, RegisterView
```

## 14. Notifications and background work

Outbox pattern for SMS/email, delivery receipt generation, cheque reminders, and bank jobs. The
worker claims messages with `FOR UPDATE SKIP LOCKED`, sends through adapters, records attempts, and
applies bounded exponential backoff. Reminders are deduplicated per event/day. Notification failure
never rolls back a committed shipment, proof, or cheque transition.

## 15. Integrations

- **SMS/OTP:** template registry, delivery reports, per-number rate limits, provider failover.
- **Object storage:** private bucket, pre-signed upload/download, encryption, lifecycle rules.
- **Bank cheque inquiry:** advisory snapshots; responses stored with source reference; never
  auto-clear a cheque without an authoritative statement or finance confirmation.
- **Payment gateway:** hosted/tokenized payments; webhook signature verification; idempotent
  processing; no card data stored.
- **Maps/geocoding:** server-side key, cached results, no client key with broad scope.

Each integration requires its own SPEC and ADR when activated.

## 16. Security, privacy, and compliance

Threat model: account takeover, OTP brute force, IDOR on shipments/cheques/evidence, evidence
tampering, replay of POD or cheque transitions, privilege escalation, signed-URL leakage, secret
leakage, and financial manipulation through race conditions.

Controls:

- Argon2id passwords; hashed OTPs; rate limits and lockout; session revocation.
- Backend RBAC + ownership scoping in repositories and use cases.
- CSRF protection and secure cookie attributes.
- TLS everywhere; encryption at rest for database, backups, and object storage.
- Field-level encryption for national IDs and IBANs where required.
- Audit logs for privileged, evidence, and financial actions.
- Data minimization, retention/deletion workflows, and export capability with retention carve-outs.
- Privacy notice and terms reviewed before launch; a formal legal review is required before making
  e-signature or compliance claims.

## 17. Non-functional targets

- Availability: 99.5% monthly for the first production stage, measured on public API endpoints.
- Performance: p95 < 500 ms for ordinary reads/writes, excluding SMS/bank latency; POD finalize
  < 2 s after upload.
- Correctness: zero accepted double assignments; zero cheque allocations above the cheque amount;
  zero deliveries without proof.
- Security: no known critical/high vulnerabilities at release.
- Recovery: RPO ≤ 15 minutes for financial data, RTO ≤ 4 hours (proposed; confirm before launch).
- Accessibility: WCAG 2.2 AA target.
- Maintainability: automated tests, migrations, linting, type checks, and documented operations.

These are proposed engineering targets, not measured guarantees.

## 18. Deployment view

- Static frontend served from CDN or a reverse proxy.
- FastAPI behind a load balancer, stateless, horizontally scalable.
- PostgreSQL with managed backups and PITR.
- Background worker for outbox, reminders, and receipt generation.
- Private object storage for evidence and KYC.
- SMS and bank/payment adapters configured per environment.
- Centralized logs and metrics; alerting on stuck shipments, POD failures, and cheque due dates.

Containerize services for repeatable development and deployment. Use environment-specific
configuration and secrets. Do not commit production credentials. CI runs lint, type-check, tests,
build, and migration validation.

## 19. Architecture risks

| Risk | Impact | Mitigation |
|---|---|---|
| Duplicate assignment under concurrency | Critical | Conditional offer update + partial unique index (ADR-0005) |
| POD forgery or replay | Critical | OTP binding, idempotency key, manifest hash, audit, anomaly alerts |
| Cheque overallocation or double clear | Critical | Row lock + check constraint + conditional transitions |
| Ledger drift | Critical | Double-entry invariant, reconciliation jobs, immutable statements |
| Evidence loss on flaky networks | High | Offline queue, client proof ID, resumable uploads |
| Sensitive evidence leakage | High | Private storage, signed URLs, access audit, field encryption |
| Bank inquiry treated as truth | High | Advisory-only model, explicit finance confirmation |
| Timezone/Jalali mistakes in due dates | Medium | UTC storage, `Asia/Tehran` business-day service, boundary tests |
| Scope expansion | High | Feature intake gate, phased roadmap, non-goals |

## 20. ADR governance

Create one ADR per material architecture decision. ADRs are immutable historical records;
supersede rather than rewrite accepted decisions. Required ADRs:

- ADR-0001 Modular monolith and module boundaries.
- ADR-0002 Authentication, sessions, and authorization model.
- ADR-0003 Delivery proof and signature evidence.
- ADR-0004 Money, cheque lifecycle, and double-entry ledger.
- ADR-0005 Dispatch assignment concurrency.
- ADR-0006 Time, timezone, and Jalali presentation.
- ADR-0007 Evidence file storage and access.
- Further ADRs for bank inquiry, payments, offline PWA, and reporting when those phases begin.

## 21. Open decisions

- Is carrier KYC self-service with automated checks, manual review, or both?
- What is the launch service area and tariff model (zone-based vs distance-based)?
- Are multi-stop shipments supported at launch?
- Which payment terms and cheque policies are enabled?
- What are the retention periods and legal basis for POD, KYC, and financial records?
- Which SMS, storage, bank inquiry, and payment providers are approved?
- What are the expected volumes, peak concurrency, availability target, RPO, and RTO?
