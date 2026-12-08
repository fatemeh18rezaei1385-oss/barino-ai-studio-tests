# AGENTS.md — Engineering Rules for AI Agents

## 1. Mission and product context

You are contributing to **Barino** («بارینو»), a **wholesale goods distribution management platform** (`نرم‌افزار مدیریت توزیع کالا برای عمده‌فروشی‌ها`) — **NOT** an e-commerce store or a general consumer order-taking marketplace. A wholesale owner (`WHOLESALE_OWNER`) creates a daily delivery list — selecting shops, goods and planned quantities — and assigns it to a driver (`DRIVER`) manually or via an extensible auto-dispatch engine. The driver views the route and stops, delivers the goods, records actual delivered quantities alongside any planned-vs-delivered discrepancy, captures photos of the cargo and receipt, records exact delivery timestamp/status, and collects the shopkeeper's (`SHOPKEEPER`) **handwritten signature drawn with a finger on the touchscreen canvas** (never biometric fingerprint authentication). The owner monitors distribution live, reviews daily and monthly reports, and manages customer cheques (due dates, reminders, cleared vs. bounced status).

This is an evidence and reconciliation product, not a CRUD app. The following invariants are
non-negotiable and override convenience:

- **No unproven delivery.** A shop stop may never become `DELIVERED` without a valid delivery
  evidence record: shopkeeper handwritten touchscreen signature, verified mobile (OTP), timestamp,
  device context, cargo/receipt photo evidence policy, and the exact delivered quantities.
- **Quantities are facts, not suggestions.** The driver records actual delivered quantities and may
  record a discrepancy against the planned quantity only through an explicit correction with a
  reason and photo evidence. The original planned list is never overwritten.
- **Handwritten screen signature, not biometric fingerprint.** "Digital signature" (`امضای دیجیتال`)
  in Barino exclusively means a manual signature drawn with a finger or stylus on the device
  touchscreen canvas. Do not replace it with or confuse it with fingerprint biometric authentication.
- **Immutable evidence.** Signatures, photos, receipts and corrections are append-only. A correction
  is a new superseding record, never an edit of the original.
- **A cheque is not cash.** Cheque status (`CLEARED` vs `BOUNCED` etc.), allocations and reminders
  are append-only, audited and protected by database constraints. Only `CLEARED` moves money.
- **No time or money guessing.** Instants are UTC, business days use `Asia/Tehran`, Jalali dates are
  display-only, and money is integer IRR — never floating point.
- **Location serves operations, not surveillance.** Driver location is coarse, consent-based,
  visible only to the owner and operations, and never a substitute for a delivery proof.

Make the smallest correct, maintainable, secure change that satisfies an approved specification.
Do not silently expand scope into an online storefront or consumer shopping cart.

## 2. Source-of-truth hierarchy

When instructions conflict, use this order:

1. Explicit user instruction for the current task.
2. Approved feature `SPEC.md`.
3. Approved feature `PLAN.md`.
4. Accepted ADRs in `docs/adr/`.
5. `docs/SRS.md` and `docs/ARCHITECTURE.md`.
6. Existing implementation and tests.
7. Your assumptions.

Never treat an assumption as an approved requirement. Record unresolved product or technical
questions in the feature spec, and ask when the answer changes data integrity, financial
correctness, security, user-visible behavior, or scope.

## 3. Roles and authorization

There are exactly three product roles. Do not introduce a fourth user role without an approved
specification and an ADR.

| Code | Persian | Account | Core permissions |
|---|---|---|---|
| `WHOLESALE_OWNER` | صاحب عمده‌فروشی | Business | Owns shops, delivery lists, drivers, invoices, cheques and reports for their own business. |
| `DRIVER` | راننده | Person | Sees and advances only the stops assigned to them; captures delivery evidence. |
| `SHOPKEEPER` | مغازه‌دار | Business | Sees own incoming deliveries, signs, disputes, and views own invoices and cheques. |

Rules:

- Enforce role **and** object ownership server-side on every request. A driver scoped to one
  business must never read another business's delivery list.
- A user cannot change their own role. No fourth public signup role is allowed in this product.
- **Admin / Operations decision (Phase 1 audit):** For the course demo, only the three public roles
  above exist. For production operations (`BF-03` driver KYC review, `SUSPENDED` account moderation,
  login lockout reset, unresolved dispute arbitration, SMS outbox retry, and `Asia/Tehran` holiday
  calendar management), an isolated internal Admin/Ops panel (`/admin`, non-public staff auth)
  shall be implemented separately when moving to production readiness.
- Shopkeepers are linked to a delivery by verified mobile or a business invitation, never by a
  free-typed name, so a stop cannot be signed by the wrong party.
- Mask sensitive data (cheque serials, national IDs, bank details, other shops' financials) for
  roles that do not own it.
- Never rely on the UI to enforce a permission, a quantity or a financial rule.

## 4. Feature intake gate

Before implementing a new feature or a material behavior change:

1. Read this file plus the relevant SRS, architecture, ADRs and existing code.
2. Register the item in `Task-List.md` with its `BF-##` ID, priority, dependencies, status and
   document links.
3. Create `docs/features/<ID>-<short-name>/SPEC.md` and `PLAN.md`.
4. In `SPEC.md`, define problem, actors, scope, non-goals, user journey, requirements, business
   rules, UI/API behavior, data impact, security/privacy, edge cases (including offline) and
   measurable acceptance criteria.
5. In `PLAN.md`, list ordered steps, tests to write first, migration/rollback, documentation changes
   and completion checks.
6. Create an ADR when the decision changes boundaries, the data model, consistency, evidence
   handling, financial semantics, security, deployment or a long-lived dependency. Otherwise state
   in the plan why no ADR is needed.
7. Obtain human approval before changing product behavior, data contracts, security, financial
   rules or architecture.
8. Only then implement.

A small bug fix may use a lightweight task entry, but any behavior change still needs a test and a
documented expected result. Do not create placeholder specs to bypass the gate.

## 5. Required development method: TDD

Use Red → Green → Refactor for every behavior change:

1. **Red:** write a focused test that expresses the behavior and fails for the expected reason.
2. **Green:** implement the minimum needed to pass.
3. **Refactor:** improve structure without changing behavior.
4. Add regression tests for every discovered defect.
5. Run the relevant suite after each meaningful change.

Tests must assert observable behavior, not private implementation details. Do not write
implementation first and add superficial tests afterwards.

### Test layers

- **Unit:** validation, quantity/correction rules, money and time value objects, cheque state
  machine, signature manifest hashing, Jalali conversion boundaries.
- **Integration:** repositories, transactions, API endpoints, migrations, storage adapter
  contracts, outbox dispatch.
- **Contract:** API schemas, SMS delivery reports, cheque inquiry payloads.
- **End-to-end:** owner builds a delivery list → dispatches to a driver → driver delivers with
  signature and corrected quantity → owner sees the status → cheque reminder and outcome.
- **Security:** role and object-level authorization (IDOR on deliveries, shops, cheques,
  documents), OTP rate limits, signed evidence URLs, upload validation.
- **Concurrency:** one driver accepting a stop twice; two drivers claiming the same stop; duplicate
  evidence submission; two finance actions on one cheque.
- **Time/financial boundaries:** Tehran day rollover, cheque due-date reminders, month-end
  reconciliation, integer overflow guards.

SQLite is fine for fast local tests, but never a substitute for PostgreSQL integration and
concurrency tests. Do not claim financial or assignment safety based on SQLite alone.

### UI verification

The `standalone/` app must pass `npm run build` and `npm run lint` (`node --check` on `server.js`,
`standalone/assets/auth.js`, and `standalone/assets/app.js`), load without console errors, and pass
the Playwright E2E suite (`npm run test:e2e`) across both `desktop-chromium` (`1280×800`) and
`mobile-chromium` (`390×844`) viewports with RTL and zero horizontal overflow checks. Manual checks
must be reported as manual, and automated test results are never claimed without real execution.

## 6. Architecture principles

- Start with a **modular monolith** and explicit domain boundaries.
- Planned modules: `identity`, `parties` (businesses, shops, drivers, vehicles), `delivery`
  (lists, stops, items, route order), `dispatch` (driver assignment), `evidence` (signature,
  photos, manifest), `finance` (invoices, cheques, allocations, ledger), `disputes`,
  `notifications`, `reporting`.
- Keep business rules out of HTTP handlers, Vue components and page scripts.
- Separate API, application/use-case, domain and infrastructure concerns; inject adapters at
  module boundaries.
- Prefer boring, proven technology. Avoid premature microservices, event sourcing, CQRS and
  distributed locks.
- Model money, quantities, phone numbers, national IDs, cheque serials and time intervals as value
  objects, not loose primitives.
- Persist instants in UTC; evaluate business days in `Asia/Tehran`; render Jalali only for display.
- Make important side effects explicit, idempotent and observable.

## 7. Backend rules

- Python 3.12+ with type hints throughout.
- FastAPI routers handle only HTTP: parsing, auth context, response mapping, status codes.
- Use cases live in application services; invariants live in domain logic.
- Pydantic schemas for requests/responses; never expose ORM objects.
- SQLAlchemy 2.x typed mappings with explicit transaction boundaries; Alembic for every schema
  change; never `create_all()` in production.
- Request-scoped sessions, closed reliably. No network calls while holding a transaction or row
  lock.
- Stable error codes and one envelope:
  `{"error": {"code": "...", "message": "...", "fields": {...}, "request_id": "..."}}`.
- Cursor pagination for event streams, limit pagination for searchable lists.
- `Idempotency-Key` for delivery-list creation, assignment acceptance, delivery finalization and
  every cheque command.
- Validate uploads by content sniffing, size and extension; never trust `Content-Type`.
- Never log passwords, OTPs, tokens, signatures, cheque images, national IDs or unnecessary
  personal data.

## 8. Delivery list, dispatch and route rules

### 8.1 Delivery lifecycle

- `DeliveryList`: `DRAFT → PLANNED → DISPATCHED → IN_PROGRESS → COMPLETED | CANCELLED`.
- `Stop`: `PENDING → ASSIGNED → EN_ROUTE → DELIVERED | DISPUTED | FAILED | SKIPPED`.
- Transitions are explicit, validated by a state machine, and recorded in an append-only
  `DeliveryEvent` with actor, reason, timestamp and correlation ID.
- A stop reaches `DELIVERED` only through the delivery use case that persists evidence. There is no
  generic "set status" endpoint.
- Route order belongs to the list and may be reordered by the owner or driver before a stop is
  reached; every reorder is recorded.
- Cancelling a dispatched stop notifies the driver and any affected shopkeeper; a delivered stop can
  never be cancelled.

### 8.2 Assignment

- One active driver per delivery list; a driver cannot hold two overlapping active runs without an
  explicit override that is audited.
- Accepting or assigning must be atomic under concurrency (row lock plus constraint). An expired
  offer never becomes an assignment.
- **Extensible Auto-Dispatch architecture:** Manual driver assignment (`BF-10`) must sit behind a
  pluggable `DispatcherStrategy` interface so an automated driver assignment engine (`Auto-Dispatch`
  scoring by route, capacity, KYC status and availability) can be added without rewriting delivery
  or locking logic.
- Reassignment is a new assignment record, never an overwrite of history.
- Drivers see only their assigned stops and the contact data needed to complete them.

### 8.3 Quantities and corrections

- Planned items are snapshotted at dispatch; later edits cannot rewrite what the driver was told to
  deliver.
- A correction records `planned_quantity`, `delivered_quantity`, unit, reason
  (`SHORTAGE`, `DAMAGE`, `REFUSED`, `SUBSTITUTION`, `OTHER` with note) and optionally a photo.
- Corrections require the shopkeeper's acknowledgement in the same evidence flow. A correction is
  never a silent edit and never deletes an item line.
- Stock and receivables derive from delivered quantities, not planned quantities.

## 9. Proof of delivery and evidence

A delivery proof must contain at least:

- `stop_id`, `proof_id` (server), `client_proof_id` (device-generated, unique) for idempotent
  upload;
- signer full name and relation (`SHOPKEEPER`, `EMPLOYEE`, `FAMILY`, `OTHER` with note);
- signature image drawn **by hand with a finger or stylus on the device touchscreen canvas**
  (not biometric fingerprint data), with capture metadata: signed-at UTC, device ID, app version,
  timezone offset;
- OTP verification for the shopkeeper's registered mobile (hashed code, verification time,
  attempts);
- delivered item lines with actual delivered quantities vs. planned quantities, plus any discrepancy
  reasons;
- cargo and paper receipt photos (`عکس بار و رسید`) and a delivery note;
- optional coarse geolocation captured only with consent; never required to complete a delivery;
- a SHA-256 hash over a canonical JSON manifest of metadata and file hashes.

Rules:

- Finalizing a delivery is idempotent: a duplicate `client_proof_id` returns the original proof.
- Evidence rows and objects are immutable. Amendments reference the original and require a reason
  and an actor.
- A paper waybill photo is an exception path and must be reviewed by the owner before the stop
  counts as delivered.
- Signature and cargo/receipt images are served only through short-lived signed URLs after an access
  check.
- Do **not** conflate the touchscreen handwritten signature with biometric fingerprint readers. Even
  if device biometrics are ever proposed in a future spec as an extra auth factor, they never replace
  the handwritten canvas signature and raw biometric data is never stored.
- Do not claim a legally qualified electronic signature. Legal review is required before any
  contractual claim.

## 10. Cheque and finance rules

### 10.1 Money

- All amounts are integer **IRR** in `BIGINT`. No floating point; no JavaScript `number` arithmetic
  for money at the boundary — use integer strings/BigInt.
- Currency is explicit even if only `IRR` is enabled.
- Persian digits and thousand separators are display-only.

### 10.2 Cheque lifecycle

- `REGISTERED → IN_COLLECTION | CANCELLED`
- `IN_COLLECTION → CLEARED | BOUNCED`
- `BOUNCED → REPRESENTED | RETURNED | LEGAL_ACTION`
- `REPRESENTED → CLEARED | BOUNCED | RETURNED`
- `CLEARED → SETTLED`
- `SETTLED`, `RETURNED`, `CANCELLED` are terminal.

Rules:

- Transitions are server-validated and recorded in an append-only `ChequeEvent` with actor,
  timestamp, reason (mandatory for `BOUNCED`, `RETURNED`, `CANCELLED`) and source
  (`MANUAL`, `BANK_INQUIRY`, `IMPORT`).
- A cheque is cancelled only before deposit.
- `BOUNCED` reopens every active allocation atomically and raises an alert for legal follow-up.
- Cheque images and the drawer's national ID are sensitive: store outside the web root, encrypt at
  rest, serve through short-lived signed URLs.
- Bank inquiry is an advisory snapshot (`source_ref`, `fetched_at`); the bank statement or the
  finance record is authoritative.

### 10.3 Due-date reminders

- Reminder dates are computed in `Asia/Tehran`, skipping non-business days per configuration, and
  deduplicated per cheque/day/recipient.
- A reminder contains shop, amount, cheque serial (masked), due date (Jalali) and the owner's
  business name. The message template in `docs/SRS.md` is the baseline.
- Sending a reminder is an explicit, one-click action with a preview; the recipient is the drawer
  recorded on the cheque, never an arbitrary number.
- Reminders are queued through the outbox after commit and retried with bounded backoff.
- Do not send reminders during configured quiet hours; do not send more than one per cheque per
  day.

### 10.4 Allocations and settlement

- The sum of active allocations for a cheque never exceeds its amount. Enforce with a row lock plus
  a database check constraint or a materialized `allocated_amount`, and prove it under concurrency.
- Allocation and release are atomic and idempotent per `(cheque_id, target_type, target_id)`.
- Every financial movement produces balanced double-entry ledger lines. A cheque creates a
  receivable until `CLEARED`; only then does it affect cash.
- Never hard-delete a cheque, allocation or ledger entry. Reverse with a compensating entry.

## 11. Frontend rules

- Vue 3 Composition API with TypeScript and `<script setup>` in the product app; the
  dependency-free `standalone/` demo is the reference implementation for UI behavior until the
  product frontend exists.
- The UI is **RTL-first and Persian**. All user-facing copy is Persian; identifiers, API fields and
  code are English. Use `docs/DOMAIN-GLOSSARY.md`.
- Mobile-first for the driver: thumb-reachable primary actions, large targets, one stop per screen,
  clear route progress.
- Split pages, components, composables, API clients, stores and view models. Use Pinia only for
  genuinely shared client state.
- Every asynchronous flow needs loading, empty, success, error, disabled and retry states. Disable
  submit while in flight; make retries idempotent.
- Money inputs accept Persian/Arabic digits, normalize, strip separators, submit integer strings.
- Search and filter inputs (both UI and API) **must** normalize Persian/Arabic digits (`۰-۹`, `٠-٩`)
  and Arabic characters (`ي`, `ك` → `ی`, `ک`) before matching (`FR-36a`), with sticky filter headers
  and zero horizontal overflow down to `360px` viewport width.
- Dates display Jalali, submit ISO 8601 UTC, and name `Asia/Tehran` where business-day semantics
  matter.
- Signature capture uses pointer/touch events (`touch-action: none`) for **finger-drawn handwriting
  on screen**, scales the canvas for device pixel ratio, supports clear/undo, rejects blank canvases,
  and keeps stroke data local until submit. Provide a paper fallback and an accessible alternative.
- Quantity correction UI must show planned vs. actual delivered quantity side by side, compute the
  discrepancy live, and require a reason whenever they differ.
- Ensure semantic HTML, labels, keyboard navigation, visible focus and accessible errors
  (`aria-describedby`, `role="alert"`, focus the first invalid field).
- Preserve the existing `standalone/` visual design system unless a task explicitly asks for UI
  redesign. Legacy two-role (`SHIPPER`/`CARRIER`) code in `standalone/assets/app.js`/`app.ts` and
  `frontend/src/` is technical debt scheduled for cleanup/migration (`T-02`, `T-04`).
- Respect `prefers-reduced-motion`; no animation may block input.
- Do not put authorization or financial decisions only in the UI.

## 12. API and compatibility

- Public APIs are versioned under `/api/v1` with explicit schemas.
- Consistent naming, status codes, pagination, filtering and error envelopes.
- Public tracking and signing links use unguessable tokens, never sequential IDs.
- `409` for state conflicts, `422` for validation, `401`/`403` distinguished.
- `Idempotency-Key` on the mutating endpoints listed in the relevant spec.
- No breaking change without a documented migration/deprecation plan; keep OpenAPI accurate.
- UTC ISO 8601 instants in payloads; include the IANA timezone where business-day semantics matter.

## 13. Security and privacy

- Least privilege, deny by default, authorization enforced in use cases.
- Argon2id for passwords. Hash OTP codes; store attempts, expiry and lockout state.
- Secure, HttpOnly, `SameSite` cookies for browser sessions, with CSRF protection for cookie-based
  mutations. Never put long-lived credentials in `localStorage`.
- Rate-limit login, OTP request/verify, password reset, public tracking lookup and cheque actions.
- Verify mobile ownership before a shopkeeper can sign or a driver can accept work.
- Require driver KYC approval (licence, vehicle, insurance) before paid assignments.
- Short-lived, single-use password-reset tokens.
- Audited, minimized access to signatures, photos, cheque images, KYC documents and national IDs;
  never expose raw storage keys.
- Keep secrets out of source control, the frontend bundle and demo pages.
- Audit privileged actions, delivery finalization, dispute decisions and every financial
  transition.
- Define retention, export and deletion, with an explicit carve-out for records under legal
  retention.
- The `standalone/` demo stores fabricated demo accounts in browser storage and is not an
  authentication implementation. Never enter real credentials or personal data into it.
- Do not claim legal compliance (GDPR, Iranian e-commerce law, e-signature law) without documented
  legal and operational review.

## 14. Database and migrations

- SQLite is the default local database for fast tests; PostgreSQL is production and the only
  authority for locking, exclusion constraints, partial indexes, JSON behavior and migration
  validation.
- SQLAlchemy 2.x and Alembic; deterministic, reviewed, reversible-where-practical migrations.
- Test migrations from the previous released schema against PostgreSQL.
- Avoid SQLite-specific SQL in application logic; isolate PostgreSQL features behind
  repositories/migrations and document them.
- Never use SQLite in production.
- Use `BIGINT` for money and quantities, `TIMESTAMPTZ` for instants, check constraints for status
  values and non-negative amounts.

## 15. Integrations and side effects

- SMS/OTP, bank cheque inquiry, maps/geocoding and object storage sit behind adapter interfaces.
- Use an outbox for SMS, reminders and bank jobs; never send before the transaction commits.
- Webhook handlers are authenticated, idempotent and replay-safe.
- Store external references and sync status. Retry transient failures with bounded exponential
  backoff; route exhausted failures to a reviewable state.
- Never treat a bank inquiry or an SMS delivery report as authoritative for internal financial
  state.

## 16. Observability and operations

- Structured logs with request/correlation IDs; redact signatures, OTPs, national IDs, cheque
  images and bank data.
- Health and readiness endpoints that leak nothing internal.
- Metrics for: stops stuck past SLA, delivery-proof failures, OTP failure rate, assignment
  conflicts, overdue stops, cheque due in 3/1 days, bounce rate, reminder delivery failures,
  allocation conflicts and outbox lag.
- Backups, restore drills, migration procedures and an incident runbook before production.
- Do not add monitoring infrastructure without a concrete operational requirement.

## 17. Code quality

- Follow the repository's formatter, linter and type-checker configuration.
- Clear names, small functions, one responsibility.
- No broad exception catches; translate known exceptions at boundaries.
- Never suppress a failing test or weaken an assertion to get a green build.
- Do not add dependencies without justification and a maintenance/security check; record material
  choices in an ADR.
- Remove dead code and unused dependencies introduced by your change.
- No TODO comments as a substitute for required work; deferrals become tracked tasks.

## 18. Required workflow for every task

Before editing:

- Inspect the repo structure, relevant modules, tests and docs.
- Read the linked SPEC, PLAN and ADRs.
- Confirm the task is approved and unblocked.
- State assumptions and the likely files to change.

During work:

- Follow TDD.
- Keep changes scoped.
- Update tests, schemas, migrations, docs and examples together.
- Never fabricate command output or claim tests ran when they did not.

Before completion:

- Run formatter, linter and type checks.
- Run focused tests, then the relevant suite; run PostgreSQL integration/concurrency tests when
  persistence, assignment or financial correctness is touched.
- Review migration upgrade and rollback.
- Check authorization, privacy, evidence integrity and financial implications.
- Update `Task-List.md`, the feature `PLAN.md` and relevant docs.
- Report exactly what changed, the commands actually run, results, limitations and follow-ups.

## 19. Definition of Ready (DoR)

A feature is Ready only when:

- It has a `Task-List.md` entry with a unique ID and priority.
- `SPEC.md` and `PLAN.md` exist and are reviewed.
- User journey and acceptance criteria are testable.
- Dependencies and non-goals are explicit.
- Data, API, security, evidence and financial implications are identified.
- Required ADRs exist, or the plan records why none is required.
- Test strategy is defined, including PostgreSQL tests when relevant.

## 20. Definition of Done (DoD)

A feature is Done only when:

- All acceptance criteria pass.
- TDD evidence exists in the suite.
- Relevant unit, integration and end-to-end tests pass; PostgreSQL tests pass where applicable.
- Authorization, validation, error and edge cases are covered.
- Evidence and financial invariants are protected by tests and database constraints.
- Migrations and rollback notes are complete.
- API docs and user-facing copy are updated.
- Logs and metrics are adequate for operations.
- No known critical security or data-integrity defect remains.
- `Task-List.md` and `PLAN.md` are updated.
- The agent provides an honest completion report.

## 21. Agent communication protocol

For each task report:

1. Task ID and linked specification.
2. Understanding of the expected behavior.
3. Assumptions and open questions.
4. Planned files/modules and tests.
5. Implementation summary.
6. Commands actually executed and their results.
7. Migration/operational impact.
8. Remaining risks and follow-up tasks.

If asked to implement without its SPEC/PLAN, stop at the intake gate and create or request approval
for those documents. Do not bypass this rule because the change looks small.

## 22. Domain language and naming

- Code, database identifiers and API fields are **English**; user-facing copy is **Persian**.
- Use `docs/DOMAIN-GLOSSARY.md`. Do not invent synonyms in code:
  `delivery_list` (not `route`), `stop` (not `order`), `shop` (not `customer`),
  `shopkeeper` (not `recipient`), `wholesale_owner` (not `merchant` or `shipper`),
  `driver` (not `carrier`), `delivery_proof` (not `receipt` for the evidence entity),
  `cheque` (British spelling, everywhere).
- Tracking codes, delivery codes and cheque serials are never authorization tokens.

## 23. تست‌های End-to-End، بک‌اند و مستندات تست (`docs/test-plan.md`)

طرح جامع تست نرم‌افزار در `docs/test-plan.md` نگهداری می‌شود و پوشش تست‌های پروژه شامل سه لایه است:

1. **تست‌های End-to-End با Playwright (`agentic-scheduling-blueprint/tests/e2e/`):**
   - **`auth-and-navigation.spec.ts`**: ریدایرکت `index.html` به `login.html`، ثبت‌نام سه‌نقشی و تأیید OTP (`register.html`)، حساب‌های نمایشی، قفل امنیتی پس از ۵ تلاش ناموفق، محافظ نشست `dashboard.html`، خروج امن، چیدمان RTL و اسکرول صحیح.
   - **`wholesale-owner-journey.spec.ts`**: جستجوی سراسری با ارقام فارسی، ساخت لیست توزیع جدید، پیشنهاد تخصیص خودکار راننده، فیلتر سفارش‌ها، ثبت چک، یادآور سررسید، تغییر وضعیت چک به پاس‌شده، دفتر مغازه‌ها و گزارش روزانه/ماهانه.
   - **`driver-journey.spec.ts`**: مسیر امروز، مراحل بارگیری و در مسیر، تغییر مقدار واقعی تحویل و ثبت علت اختلاف، عکس بار و رسید، کنترل خطا و تأیید OTP مغازه‌دار، امضای دستی روی Canvas، قفل مدرک تحویل، دریافت رسید و پنل کناری سرمه‌ای (دسکتاپ و موبایل، بدون منوی چک).
   - **`shopkeeper-journey.spec.ts`**: جستجوی بارهای در راه، مشاهده اقلام و امضا، دانلود رسید، تأیید تحویل چک، پروفایل فروشگاه و چرخه کامل یکپارچه سه‌نقشی (`BRN-1405-106`).
2. **تست‌های API و RBAC (`/api/v1/*`):**
   - بررسی احراز هویت با کوکی `HttpOnly` (`barino_sid`)، محافظ CSRF (`X-Requested-With: Barino-Web` / `Origin`)، عملیات کامل CRUD روی سفارش‌ها، کاربران و چک‌ها، و اطمینان از دریافت `403 Forbidden` برای دسترسی‌های غیرمجاز (مانند دسترسی `DRIVER` به چک‌ها، مدیریت کاربران یا `/api/v1/admin/*`).
3. **تست‌های دیتابیس SQLite (`DATABASE-DESIGN.md` و `backend/db.js`):**
   - فعال‌بودن `PRAGMA foreign_keys = ON;`، حالت `WAL`، جدول‌های `STRICT` و تریگرهای تغییرناپذیری (`delivery_proofs`، `audit_logs` و سقف تخصیص در `cheque_allocations`).

### دستورالعمل اجرا و بررسی تست‌ها

- **پیش‌نیاز مرورگر:** نصب Chromium از طریق `npx playwright install chromium`.
- **بررسی نحو و بیلد کل فایل‌های سرور و کلاینت:**
  - `npm run build`
  - `npm run lint`
- **اجرای همه تست‌های سرتاسری (۱۴ سناریو × ۲ پلتفرم `desktop-chromium` `1280×800` و `mobile-chromium` `390×844` = ۲۸ تست):**
  - `npm run test:e2e` یا `npx playwright test`
  - اجرای یک فایل مشخص: `npx playwright test agentic-scheduling-blueprint/tests/e2e/driver-journey.spec.ts`
- در زمان اجرای Playwright، فایل `playwright.config.ts` به‌صورت خودکار سرور `node server.js` را روی `PORT=3100` با دیتابیس و پوشه شواهد ایزوله (`BARINO_DB_PATH=./data/barino-e2e.sqlite`، `BARINO_EVIDENCE_DIR=./data/evidence-e2e`، `BARINO_E2E_ISOLATION=1`) بالا می‌آورد و پیش از هر تست وضعیت را بازنشانی می‌کند.
- هرگونه `test.fixme` فقط در صورت پیاده‌سازی‌نشدن واقعی قابلیت در رابط کاربری مجاز است و هرگز نباید با تغییر ساختگی یا ضعیف‌کردن assertion تست را سبز نشان داد.

## 24. دستورالعمل توسعه، اجرا و قواعد حفظ ظاهر (Runtime & Development Workflow)

- **ساختار اجرایی سرور و دیتابیس محلی:**
  - فایل `package.json` ریشه دارای `"type": "module"` است. اجرای محلی و تولیدی با دستور `npm run dev` یا `npm start` (`node server.js`) انجام می‌شود که روی پورت `PORT` (پیش‌فرض `3001`) فایل‌های استاتیک `agentic-scheduling-blueprint/standalone` و APIهای `/api/v1/*` متصل به SQLite (`backend/db.js`، مسیر پیش‌فرض `./data/barino.sqlite`) را سرو می‌کند.
  - مستندات کلیدی ریشه و پوشه `docs/`: طراحی کامل دیتابیس در `DATABASE-DESIGN.md` (ریشه)، طرح تست در `docs/test-plan.md`، مشخصات داشبوردها در `docs/dashboard-specification.md`، سفر کاربر در `docs/user-journey.md` و ماتریس دسترسی در `docs/role-permission-matrix.md`.
- **اصول دیباگ و نگهداری:**
  - پیش از اصلاح خطاهای احتمالی تست، اسکرین‌شات‌ها و `error-context.md` در `test-results/` بررسی شوند و هر دو نمای دسکتاپ و موبایل از نظر RTL و نبود سرریز افقی (`scrollWidth <= clientWidth + 1`) تایید گردند.
  - پس از تغییرات نهایی حتماً `npm run build && npm run lint && npm run test:e2e` اجرا شده و فقط خروجی واقعی اجرا گزارش شود.
- **قانون طلایی حفظ ظاهر و عدم پوش خودسرانه:**
  - ساختار و کدهای ظاهری HTML و CSS (`login.html`، `register.html`، `dashboard.html`، `index.html`، `styles.css`، `auth.css`) بدون تغییر حفظ می‌شوند و هیچ تغییری بدون تأیید صریح کاربر به GitHub پوش نمی‌شود.
