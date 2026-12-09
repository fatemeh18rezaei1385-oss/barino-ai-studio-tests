# Implementation Plan — F-002 Identity

- **Status:** In Progress — standalone demo delivered and manually verified; backend pending.
- **Related SPEC:** `SPEC.md`
- **Related ADRs:** ADR-0008 (authentication and sessions), ADR-0002 (database environments)

## 1. Implementation approach

> **Current-phase override (2026-11-24):** per an explicit user instruction, `standalone/login.html`
> is now a self-contained demo with hardcoded credentials (`admin` / `1234`) and native `alert`
> messages; it no longer loads `app.js`, creates a session, or redirects. Registration, OTP and the
> dashboard still use `app.js`. The production section below remains the long-term plan.

The delivered slice is a **dependency-free browser demo** under `standalone/`. It exists to make the
login, registration and OTP journeys reviewable without installing packages or running a backend.
The production frontend baseline (Vue 3 + TypeScript) is still the plan of record, but the earlier
`frontend/` scaffold is optional reference code: it was not installed, built, or tested.

Split the feature into three independently verifiable slices:

1. **Standalone demo (delivered):** HTML pages, RTL Persian CSS design system, validation, local
   demo accounts, OTP step, dashboard session guard, typed reference source, manual browser
   verification.
2. **Vue production frontend (optional / pending):** routes, typed API client, Pinia session store,
   components, real error mapping, automated tests. Requires the F-001 toolchain and approval to
   install dependencies.
3. **Backend (pending):** FastAPI endpoints, Argon2id hashing, OTP challenges, sessions and CSRF,
   rate limiting, audit events, Alembic migrations, PostgreSQL concurrency and security tests.

The standalone demo must never be deployed or represented as real authentication. Demo accounts are
seeded in `localStorage`, the OTP is fixed, and no security control exists server-side.

## 2. Ordered tasks

### Slice A — standalone demo (done)

| # | Task | Files | Verification | Status |
|---|---|---|---|---|
| A1 | Login page: username/password, hardcoded test account, native alert feedback | `standalone/login.html` | Manual | Done |
| A2 | Registration page: role choice, fields, terms, OTP step | `standalone/register.html` | Manual | Done |
| A3 | Authenticated dashboard with role-specific cards and logout | `standalone/dashboard.html` | Manual | Done |
| A4 | RTL Persian design system, auth brand panel, responsive breakpoints | `standalone/assets/styles.css` | Manual | Done |
| A5 | Runtime for registration/dashboard: normalization, local accounts/session, OTP UX | `standalone/assets/app.js` | Browser walkthrough | Done |
| A6 | Typed reference source mirroring the runtime | `standalone/assets/app.ts` | Node type-stripping parse | Done |
| A7 | Demo documentation, file map, credentials, limitations | `standalone/README.md` | Review | Done |
| A8 | Automated tests, axe audit, error-summary and offline-retry controls | — | — | Not started |

### Slice B — Vue production frontend (optional)

| # | Task | Files | Status |
|---|---|---|---|
| B1 | Scaffold Vue 3 + TS + Vite + Router + Pinia + Vitest | `frontend/package.json`, configs | Partial, unbuilt |
| B2 | Validation domain and UI primitives | `frontend/src/domain/`, `frontend/src/components/ui/` | Partial |
| B3 | Typed API client and mock adapter | `frontend/src/services/api/` | Partial, unverified |
| B4 | Session store, router guards, views | `frontend/src/stores/`, `frontend/src/views/` | Partial |
| B5 | Tests, type check, production build | `frontend/tests/` | Not run |

### Slice C — backend (pending)

| # | Task | Files | Test first |
|---|---|---|---|
| C1 | Domain value objects: `MobileNumber`, `PasswordPolicy`, `PersonName` | `backend/app/modules/identity/domain/` | Unit tests for normalization and policy |
| C2 | Account entity, status transitions, repository port | `backend/app/modules/identity/domain/account.py` | State transition tests |
| C3 | SQLAlchemy models + migration for accounts, sessions, otp_challenges, auth_events | `backend/app/modules/identity/infrastructure/`, `migrations/` | Migration upgrade/rollback on PostgreSQL |
| C4 | Argon2id hasher and OTP code hasher behind ports | `backend/app/core/security/` | Hash/verify/timing tests |
| C5 | Register use case (duplicate mobile, terms version, OTP enqueue) | `backend/app/modules/identity/application/register.py` | Integration test + duplicate mobile |
| C6 | OTP request/verify with atomic attempts and single use | `.../application/otp.py` | Expiry, attempts, concurrent verify |
| C7 | Login, lockout, session creation/rotation/revocation | `.../application/login.py` | Lockout, cookie flags, enumeration |
| C8 | CSRF middleware and dependency | `backend/app/core/csrf.py` | Rejection tests |
| C9 | Rate limiting (Redis or DB-backed) | `backend/app/core/rate_limit.py` | 429 and retry-after tests |
| C10 | API routers and Pydantic schemas | `backend/app/api/v1/auth.py` | Contract tests |
| C11 | Password reset token flow | `.../application/password_reset.py` | Single-use, expiry, enumeration |
| C12 | Audit events with redaction | `.../application/auth_events.py` | Redaction tests |
| C13 | Wire HTTP adapter, remove mock from production build | `frontend/src/services/api/auth.ts` | E2E against real backend |

## 3. Database and migration plan

- Create `accounts`, `sessions`, `otp_challenges`, `auth_events` in one reviewed migration.
- Constraints: unique `mobile`, unique `email` where not null, check on `status` and `account_type`,
  `failed_login_count >= 0`, `expires_at > created_at`.
- Indexes: `(mobile, purpose, created_at)` for OTP lookup, `(account_id, revoked_at)` for sessions,
  `(created_at)` for audit retention jobs.
- No destructive rollback in production; downgrade only drops the new tables in development.
- Test upgrade from the previous schema and rollback on a disposable PostgreSQL database.
- Backfill: none (new feature).

## 4. API and frontend plan

- Implement the contract in `SPEC.md` §7.2 exactly; generate OpenAPI and check the frontend types
  against it.
- HTTP adapter credentials: `include` for cookies; attach `X-CSRF-Token` from the session bootstrap.
- Map error codes to Persian copy in one module; unknown codes fall back to a generic message and
  keep `request_id`.
- Replace `VITE_API_MODE=mock` with `http` in staging/production; fail the build if the mock adapter is
  imported in a production bundle (guard by `import.meta.env.PROD`).
- Router guard uses `GET /users/me` once at startup, then store state; no sensitive data in
  `localStorage`.
- The standalone demo deliberately diverges: it uses `localStorage` accounts, `sessionStorage`/
  `localStorage` sessions, and a fixed code. Keep it clearly labelled and never point it at real
  mobile numbers or personal data.

## 5. Test plan

- **Manual standalone walkthrough (performed):** validation and focus, shipper/carrier login,
  remember-me, logout, unauthenticated dashboard redirect, registration, duplicate mobile,
  Persian-digit normalization, OTP auto-advance/paste/limit/resend, deep link, lockout.
- **Unit:** normalization, policy, error mapping, countdown, strength score.
- **Component:** acceptance criteria 1–10, accessibility attributes, double-submit prevention,
  offline state.
- **Backend integration:** registration, duplicate mobile, OTP expiry/attempts/concurrency, lockout,
  session flags, CSRF, logout revocation, reset token.
- **Contract:** schema snapshots and error envelope.
- **E2E:** shipper and carrier registration, login/logout, unverified redirect.
- **Security:** enumeration, brute force, rate limit, cookie attributes, password hash.
- **PostgreSQL-specific:** concurrent OTP verification and concurrent session rotation.

No automated runner, type checker, bundler, or axe audit was executed for this delivery. The only
syntax checks performed were `node --check` for `standalone/assets/app.js` and a Node type-stripping
parse/run of `standalone/assets/app.ts` (which ended at the expected `document is not defined`
runtime line). Do not claim a green test suite until one exists.

## 6. Observability and operations

- Metrics: registration attempts/success, OTP request/verify success, OTP failure reasons, login
  failures, lockouts, rate-limit hits, session revocations.
- Alerts: OTP delivery failure rate, login failure spike, lockout spike.
- Logs: redacted mobile (`09*******67`), request ID, no passwords or codes.
- Runbook: how to unlock an account, resend OTP, investigate suspicious registration.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| OTP brute force | 6 digits, 2-minute TTL, 5 attempts, per-challenge + per-IP limits |
| Account enumeration | Generic login errors; OTP/reset always return 202 |
| Mobile normalization bugs | Single canonical function, table-driven tests with Persian/Arabic digits |
| Mock adapter leaking to production | Explicit env switch + production import guard + build check |
| RTL/LTR mixing in inputs | `dir="ltr"` on mobile/email/password, Persian labels with `dir="rtl"` |
| Standalone demo mistaken for complete auth | Status documented in README, Task-List, SPEC, PLAN and an in-page demo badge |
| Browser storage cleared or blocked | Demo seeds accounts again; copy explains browser-local state |

## 8. Rollout and rollback

- Standalone demo: plain files; no deployment required. Publish only as a labelled demo, never as a
  production login endpoint.
- Vue frontend: ships behind the app shell after toolchain approval and tests.
- Backend rollout: deploy migration first (additive), then application, then enable the HTTP adapter.
- Rollback: revert the frontend to the previous build; disable registration via a feature flag if OTP
  delivery degrades. Never roll back by deleting accounts.

## 9. Completion checklist

- [x] Standalone pages, runtime, styles and typed reference source delivered.
- [x] Current-phase hardcoded login (`admin` / `1234`) and both alert messages verified in Chromium.
- [x] Manual browser walkthrough of the demo flows (documented in `SPEC.md` §12).
- [x] `node --check` passes for `app.js`; `app.ts` parses under Node type stripping.
- [x] Demo limitations documented in `standalone/README.md`, root README and Task-List.
- [ ] Automated tests and accessibility audit for the demo or Vue slice.
- [ ] Vue type check and production build.
- [ ] Backend endpoints and migrations implemented.
- [ ] PostgreSQL integration/concurrency tests pass.
- [ ] Real SMS/OTP delivery wired through F-014.
- [ ] Security review (enumeration, brute force, cookies, CSRF).
- [ ] Lint/format checks configured and passing for both apps.
- [ ] Task-List and this plan updated at completion.
