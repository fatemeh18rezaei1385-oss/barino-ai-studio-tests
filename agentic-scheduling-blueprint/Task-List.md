# Task List

Project-wide intake and delivery control for **Barino** — wholesale delivery with signed proof of
delivery and cheque reminders. Every feature is registered here before implementation. A task is not
Ready until its `SPEC.md` and `PLAN.md` exist and are reviewed (`AGENTS.md` §4, §19).

Backlog IDs follow `docs/SRS.md` §4 (`BF-01` … `BF-32`). The three product roles are
`WHOLESALE_OWNER` (صاحب عمده‌فروشی), `DRIVER` (راننده) and `SHOPKEEPER` (مغازه‌دار). There is no
fourth user role in this version.

## Status definitions

- `Proposed` — captured, not specified.
- `Specifying` — SPEC/PLAN being prepared.
- `Review` — awaiting product/architecture approval.
- `Ready` — approved and eligible for implementation.
- `In Progress` — implementation underway using TDD.
- `Blocked` — waiting for a dependency or decision.
- `In Review` — implementation complete, awaiting review/verification.
- `Done` — Definition of Done satisfied.
- `Deferred` — postponed with rationale.

## Priority definitions

- `P0` — release blocker: security, evidence integrity, financial correctness.
- `P1` — required for the first end-to-end release.
- `P2` — valuable, after the first release.
- `P3` — optional enhancement.

SRS priority mapping: `MVP ترم` → P0/P1, `تکمیل ترم` → P1/P2, `فاز بعد` → P3/Deferred.

## Feature intake checklist

- [ ] Assign/confirm a `BF-##` ID from `docs/SRS.md` §4.
- [ ] Add or update the row below with priority, dependencies, status and links.
- [ ] Create `docs/features/<ID>-<short-name>/SPEC.md` and `PLAN.md`.
- [ ] Define the owner / driver / shopkeeper journeys as applicable.
- [ ] Add testable acceptance criteria, including offline, concurrency and time-boundary cases.
- [ ] Identify data, API, authorization, privacy, evidence, financial and operational impact.
- [ ] Create the required ADR(s), or record why none is needed.
- [ ] Review and approve before implementation.
- [ ] Implement Red → Green → Refactor.
- [ ] Update this file and the feature PLAN on completion.

## Backlog

| ID | Area | Feature | Roles | Priority | Status | Depends on | Spec |
|---|---|---|---:|---:|---|---|---|
| BF-01 | Foundation | Three-role sign-up, login, OTP verification, sessions, logout | All | P0 | In Progress | — | `docs/features/F-002-identity/SPEC.md`¹ |
| BF-02 | Foundation | Business/shop/driver profiles and addresses | All | P0 | Proposed | BF-01 | pending |
| BF-03 | Foundation | Driver KYC: identity, licence, vehicle, insurance | Driver | P0 | Proposed | BF-01, BF-04 | pending |
| BF-04 | Foundation | RBAC, object-level ownership, sensitive-data masking | All | P0 | Proposed | BF-01 | pending |
| BF-05 | Delivery | Create, edit, cancel and view delivery lists | Owner | P0 | Proposed | BF-02, BF-04 | pending |
| BF-06 | Delivery | Cargo items: type, quantity, weight, dimensions, value, packaging | Owner | P0 | Proposed | BF-05 | pending |
| BF-07 | Delivery | Multi-stop lists with route order and time windows | Owner, Driver | P1 | Proposed | BF-05 | pending |
| BF-08 | Delivery | Pricing and quotation lock | Owner | P1 | Proposed | BF-02, BF-06 | pending |
| BF-09 | Delivery | Delivery and stop state machines with event history | All | P0 | Proposed | BF-05 | pending |
| BF-10 | Dispatch | Publish to eligible drivers or invite directly | Owner, Driver | P0 | Proposed | BF-03, BF-05 | pending |
| BF-11 | Dispatch | Atomic driver acceptance; one active run | Driver | P0 | Proposed | BF-10 | pending |
| BF-12 | Dispatch | Driver work queue with route, items and contacts | Driver | P0 | Proposed | BF-10, BF-11 | pending |
| BF-13 | Dispatch | Live stop status, delay and ETA updates | Driver, Owner | P0 | Proposed | BF-09 | pending |
| BF-14 | Tracking | Unguessable tracking link and owner progress board | Owner, Shopkeeper | P1 | Proposed | BF-09, BF-13 | pending |
| BF-15 | Delivery | Shopkeeper OTP at hand-over | Driver, Shopkeeper | P0 | Proposed | BF-12 | pending |
| BF-16 | Delivery | Signature capture with clear/undo and metadata | Shopkeeper | P0 | Proposed | BF-12 | pending |
| BF-17 | Delivery | Photos, quantity corrections and hash-sealed evidence | Driver, Shopkeeper | P0 | Proposed | BF-15, BF-16 | pending |
| BF-18 | Delivery | Delivery receipt and downloadable PDF | All | P1 | Proposed | BF-17 | pending |
| BF-19 | Delivery | Failed delivery and exception handling | Driver, Shopkeeper | P1 | Proposed | BF-17 | pending |
| BF-20 | Cheques | Register cheque: bank, serial, amount, issue and due date, drawer, images | Owner | P0 | Proposed | BF-04 | pending |
| BF-21 | Cheques | Cheque lifecycle: collection, cleared, bounced, represented, returned, legal | Owner | P0 | Proposed | BF-20 | pending |
| BF-22 | Cheques | Partial/full allocation of a cheque to invoices with an amount cap | Owner | P1 | Proposed | BF-20, BF-25 | pending |
| BF-23 | Cheques | One-click due-date reminder and collection outcome | Owner, Shopkeeper | P1 | Proposed | BF-20, BF-27 | pending |
| BF-24 | Cheques | Shopkeeper cheque view and hand-over confirmation | Shopkeeper | P1 | Proposed | BF-20 | pending |
| BF-25 | Finance | Invoices, receivables, double-entry ledger, settlement and reversal | Owner | P0 | Proposed | BF-06, BF-20 | pending |
| BF-26 | Reporting | Three-role dashboards: today's deliveries, statuses, cheques | All | P0 | In Progress² | BF-09, BF-20 | pending |
| BF-27 | Notifications | SMS/email/in-app notifications and the outbox worker | All | P0 | Proposed | BF-01, BF-15, BF-23 | pending |
| BF-28 | Disputes | Damage, shortage, delay and POD disputes with evidence | All | P1 | Proposed | BF-17, BF-25 | pending |
| BF-29 | Reporting | Driver performance, delay, delivery and cheque-age reports | Owner, Driver | P1 | Proposed | BF-17, BF-21 | pending |
| BF-30 | Security | Audit log, rate limiting, retention rules | All | P0 | Proposed | BF-04 | pending |
| BF-31 | Offline | Driver PWA with an offline evidence queue | Driver | P3 | Deferred | BF-12, BF-17 | pending |
| BF-32 | Integrations | Bank cheque inquiry, payment gateway, maps/geocoding | All | P3 | Deferred | BF-21, BF-27 | pending |

¹ BF-01 uses the existing identity documents under the legacy folder name `F-002-identity`; the
content is being migrated to the three-role model. The folder will be renamed to `BF-01-identity`
when its SPEC and PLAN are re-approved.

² BF-26 has a UI-only landing page in `standalone/dashboard.html`; data, aggregates and reports are
not implemented.

## Current sprint — Sprint 0

Goal: a coherent, demonstrable foundation for the course delivery: aligned documentation and a
production-quality authentication experience for all three roles.

| Workstream | Scope | State |
|---|---|---|
| Documentation | `AGENTS.md`, `Task-List.md`, `README.md`, `docs/DOMAIN-GLOSSARY.md` rewritten for the owner/driver/shopkeeper model | In Progress |
| BF-01 UI | New `standalone/login.html` and `standalone/register.html`: split "paper & seal" design, role selection, validation, OTP, session, demo accounts | In Review |
| BF-26 UI | Role-aware post-login landing (owner / driver / shopkeeper cards) | In Review |
| BF-01 backend | FastAPI, PostgreSQL, Argon2id, cookie sessions, CSRF, SMS adapter, rate limiting | Proposed |

Explicitly out of this sprint: real SMS delivery, KYC upload, requirements-to-delivery features,
signature canvas, cheque workflows, automated test suites.

### Sprint 0 delivery checklist

- [x] Documentation rewritten for the three-role wholesale model.
- [x] `standalone/login.html` — branded split layout, mobile + password, remember-me, demo account
      quick-fill, lockout after repeated failures, accessible errors.
- [x] `standalone/register.html` — role choice (owner / driver / shopkeeper), business-name label,
      password strength, terms, OTP step with countdown and resend.
- [x] `standalone/assets/auth.css` — self-contained RTL design system for the auth pages.
- [x] `standalone/assets/auth.js` — dependency-free demo runtime; storage keys shared with the
      dashboard.
- [x] `standalone/assets/fonts/Vazirmatn-Variable.woff2` — bundled font, no CDN.
- [x] `standalone/serve.js` — zero-dependency static server for a shared storage origin.
- [x] JavaScript syntax checked with `node --check`.
- [ ] Manual browser walkthrough of every new state (login success/failure, OTP, deep link,
      responsive widths).
- [ ] Backend endpoints, password hashing, sessions, SMS, rate limiting, password reset.
- [ ] Automated unit/component/E2E tests and an accessibility audit.

## Known documentation debt

These documents still use the older marketplace vocabulary (`shipper`, `carrier`, `recipient`) and
must be aligned before their features reach `Ready`:

- `docs/ARCHITECTURE.md` — module map and party model.
- `docs/ROADMAP.md` — phases still named for the marketplace.
- `docs/adr/0008-authentication-sessions.md` and the remaining ADRs — role codes and evidence flow.
- `docs/features/F-002-identity/SPEC.md` and `PLAN.md` — two roles; needs the shopkeeper role.

## Change log

| Date | Change |
|---|---|
| 2026-11-16 | Initial backlog for an appointment-scheduling product. Superseded. |
| 2026-11-17 | Backlog rewritten for cargo delivery, POD and cheque settlement; marketplace roles. Superseded. |
| 2026-11-17 | Dependency-free `standalone/` auth demo delivered (two roles). |
| 2026-11-24 | Login page made self-contained with hardcoded test credentials. Superseded. |
| 2026-11-25 | Backlog aligned to the three-role wholesale model (`BF-01`–`BF-32`); auth pages rebuilt on the new design; role-aware dashboard landing. |
