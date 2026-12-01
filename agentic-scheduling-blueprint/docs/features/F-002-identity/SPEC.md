# Feature Specification — F-002 Identity: Registration, Login, and Verification

- **Status:** Approved for the frontend slice; backend design approved, implementation pending.
- **Owner:** Engineering (identity module)
- **Related backlog item:** `F-002`
- **Related ADRs:** ADR-0008 (authentication and sessions), ADR-0002 (database environments)
- **Implemented slice:** `standalone/` login, registration, OTP confirmation, dashboard guard,
  validation and a typed reference source. The earlier `frontend/` Vue project is an optional,
  unbuilt reference and is not part of the verified delivery.

## 1. Problem and objective

Shippers and carriers need a trustworthy way to create an account and sign in. The platform needs a
verified mobile number before allowing shipment creation or assignment acceptance, because it is
the anchor for OTP delivery, delivery-proof verification, and dispute contact.

Objective: deliver a fast, accessible, RTL Persian authentication experience with explicit account
types, strong validation, and secure session semantics — and make the error/verification states
predictable for the backend that will follow.

## 2. Actors and permissions

| Actor | Allowed | Forbidden |
|---|---|---|
| Visitor | Register as shipper or carrier; log in; request OTP; reset password | Access any application data |
| Unverified account | Log in (limited), request/verify OTP, resend OTP | Create shipments, accept assignments, use finance |
| Verified shipper | All shipper actions permitted by F-004/F-007 | Carrier actions, internal roles |
| Verified carrier | KYC onboarding, offers after approval | Shipper actions, finance |
| Operator / finance / admin | Internal login only (F-003/F-015) | Self-registering into internal roles |

Role elevation is never available through public registration. `OPERATOR`, `FINANCE`, and `ADMIN`
accounts are provisioned by an administrator with an audit record.

## 3. User journeys

### 3.1 Shipper registration

1. Visitor selects «فرستنده» and enters full name, mobile, optional email, password, and accepts
   terms.
2. Client validates inline and blocks submission until valid.
3. `POST /auth/register` creates an `Account` in `PENDING_VERIFICATION` and sends an OTP.
4. UI moves to the OTP step, showing a masked mobile and a 60-second resend countdown.
5. Visitor enters the 6-digit code; `POST /auth/otp/verify` activates the account.
6. UI redirects to the shipper home with a welcome state.

### 3.2 Carrier registration

Same as 3.1 with «حمل‌کننده» selected. After activation the account is `ACTIVE` but
`carrier_kyc_status = NOT_SUBMITTED`; the user is routed to KYC onboarding (F-005) and cannot accept
assignments.

### 3.3 Login

1. User enters mobile and password.
2. Client validates format, disables submit, and calls `POST /auth/login`.
3. Success → session cookie set, user and CSRF token returned, redirect to the role-appropriate home.
4. `403 ACCOUNT_NOT_VERIFIED` → UI moves to OTP step and resends on request.
5. `401 INVALID_CREDENTIALS` → generic error; never reveal whether the mobile exists.
6. `423 ACCOUNT_LOCKED` → show retry time in Persian.

### 3.4 OTP resend and back navigation

- Resend is disabled until the countdown ends; the remaining seconds are announced politely.
- Going back returns to the form with entered values preserved **except** password fields.
- Editing the mobile after a challenge was issued invalidates the challenge in the UI.

### 3.5 Alternative and failure paths

- Offline or network failure: keep inputs, show a retry action, do not clear the form.
- Duplicate mobile: `409 MOBILE_ALREADY_REGISTERED`, show a link to login.
- Rate limited: `429 RATE_LIMITED` with `retry_after` seconds.
- Weak password: inline guidance, no request sent.
- Terms not accepted: submit stays disabled and the checkbox is focused on attempt.
- Already-authenticated visitor opening `/login` or `/register`: redirect to home.

## 4. Scope

### In scope

- Shipper and carrier self-registration with mobile + password.
- Mobile normalization (Persian/Arabic digits, `+98`, `0098`, spaces/dashes).
- Password policy, strength feedback, show/hide password.
- OTP request, verify, resend cooldown, attempt limit messaging.
- Login, logout, session bootstrap, role-aware redirect.
- Accessible RTL Persian UI, responsive from 360 px, keyboard support.
- Client-side validation mirroring server rules; stable error-code mapping.
- Mock API adapter for the frontend slice.

### Out of scope

- Password reset delivery (specified in API contract, implemented with F-014).
- Email verification.
- National ID / KYC data capture (F-005).
- Second factor for administrators (F-003).
- Social login, SSO, passkeys.
- Native mobile apps.
- Full backend implementation (tracked in `PLAN.md`).

## 5. Functional requirements

- **FR-F002-001 (Must):** Registration requires account type `SHIPPER` or `CARRIER`, full name,
  mobile, password, and terms acceptance; email is optional.
- **FR-F002-002 (Must):** Mobile is normalized before validation and submission.
- **FR-F002-003 (Must):** A mobile number may belong to exactly one account.
- **FR-F002-004 (Must):** Password must be 8–72 characters and contain at least one letter and one
  digit; common passwords are rejected server-side.
- **FR-F002-005 (Must):** Registration creates the account in `PENDING_VERIFICATION` and sends a
  6-digit OTP to the mobile.
- **FR-F002-006 (Must):** OTP codes expire after 2 minutes, allow 5 attempts, and are single-use.
- **FR-F002-007 (Must):** OTP resend is cooldown-limited (60 seconds) and rate-limited per mobile and
  per IP.
- **FR-F002-008 (Must):** Successful OTP verification activates the account and creates a session.
- **FR-F002-009 (Must):** Login accepts mobile + password and returns a generic error for any
  credential mismatch.
- **FR-F002-010 (Must):** Login is rate-limited with progressive lockout; locked responses include a
  retry time.
- **FR-F002-011 (Must):** Sessions use secure HttpOnly cookies with CSRF protection; no long-lived
  token in `localStorage`.
- **FR-F002-012 (Must):** Logout revokes the current session server-side.
- **FR-F002-013 (Must):** Terms acceptance stores version and timestamp.
- **FR-F002-014 (Must):** The UI must be fully usable with keyboard and screen readers, with
  `aria-invalid`, `aria-describedby`, and focused error summary.
- **FR-F002-015 (Must):** All async actions show a busy state and prevent duplicate submits.
- **FR-F002-016 (Should):** Login supports "remember me" (30-day session versus 12-hour session).
- **FR-F002-017 (Should):** Password strength is shown as weak/medium/strong using length, character
  classes, and repetition — advisory only.
- **FR-F002-018 (Could):** Passkey or SMS one-time login.

## 6. Business rules and invariants

- **BR-F002-001:** Mobile is canonical `09xxxxxxxxx` (11 digits). `+989...`, `00989...`, Persian and
  Arabic digits, spaces, and dashes are accepted and normalized.
- **BR-F002-002:** `account_type` is immutable after registration without an operator-approved
  change.
- **BR-F002-003:** OTP challenges are hashed with a server secret; plaintext codes are never stored
  in the database or logs.
- **BR-F002-004:** OTP verification is atomic: attempts increment and consumption happen in one
  transaction; concurrent correct guesses cannot both succeed.
- **BR-F002-005:** Resetting a password or verifying a mobile revokes other sessions.
- **BR-F002-006:** Internal roles are never assignable through public registration.
- **BR-F002-007:** A carrier account cannot accept assignments until KYC approval; the identity
  module exposes the state but does not make the dispatch decision.
- **BR-F002-008:** Error responses never disclose whether a mobile is registered, except through the
  authenticated registration endpoint where duplication is actionable.
- **BR-F002-009:** Every authentication failure, lockout, OTP request, and verification is audit
  logged with redacted identifiers.

## 7. UX/API behavior

### 7.1 Pages

| Route | Purpose | States |
|---|---|---|
| `/login` | Mobile + password | idle, validating, submitting, invalid credentials, locked, unverified, rate limited, offline |
| `/register` | Account creation + OTP step | idle, validating, submitting, duplicate mobile, OTP sent, verifying, expired OTP, success |
| `/` | Role-aware home placeholder after auth | greeting, role badge, sign out |

Design requirements:

- RTL layout, Persian copy, Vazirmatn with system fallback.
- Two-column desktop layout; single column below 960 px with a compact brand header.
- Minimum 44×44 px touch targets; visible focus ring; `:focus-visible` support.
- Password fields have show/hide with accessible labels.
- Form errors appear next to fields; a summary alert appears above the form.
- Numbers render with Persian digits in display; submitted values are Latin digits.
- No layout shift when errors appear; loading button keeps its width.

### 7.2 API contract

```http
POST /api/v1/auth/register
{
  "account_type": "SHIPPER" | "CARRIER",
  "full_name": "سارا محمدی",
  "mobile": "09121234567",
  "email": "sara@example.com",          // optional, null allowed
  "password": "Barino@1404",
  "accepted_terms_version": "2026-11-01",
  "locale": "fa-IR"
}
201 → {"account_id":"acc_...","verification_required":true,
       "otp":{"challenge_id":"otp_...","expires_in":120,"resend_after":60}}
409 → MOBILE_ALREADY_REGISTERED
422 → VALIDATION_ERROR with field errors
429 → RATE_LIMITED
```

```http
POST /api/v1/auth/otp/request
{"mobile":"09121234567","purpose":"REGISTRATION"}
202 → {"challenge_id":"otp_...","expires_in":120,"resend_after":60}
```

```http
POST /api/v1/auth/otp/verify
{"challenge_id":"otp_...","code":"123456"}
200 → {"account_status":"ACTIVE","user":{...},"csrf_token":"..."}
410 → OTP_EXPIRED | OTP_ATTEMPTS_EXCEEDED
422 → OTP_INVALID
```

```http
POST /api/v1/auth/login
{"mobile":"09121234567","password":"...","remember_me":false}
200 → Set-Cookie: session=...; HttpOnly; Secure; SameSite=Lax
      {"user":{"id":"usr_...","full_name":"...","account_type":"SHIPPER",
               "status":"ACTIVE","carrier_kyc_status":null},"csrf_token":"..."}
401 → INVALID_CREDENTIALS
403 → ACCOUNT_NOT_VERIFIED | ACCOUNT_SUSPENDED
423 → ACCOUNT_LOCKED {"retry_after":900}
429 → RATE_LIMITED
```

```http
POST /api/v1/auth/logout     204
GET  /api/v1/users/me        200 | 401
POST /api/v1/auth/password/reset/request   202 (always, no enumeration)
POST /api/v1/auth/password/reset/confirm   204
```

Error envelope: `{"error":{"code":"...","message":"...","fields":{...},"request_id":"..."}}`.
All messages returned to the UI are Persian; the client maps unknown codes to a generic Persian
message and keeps the `request_id` for support.

### 7.3 Validation rules (client mirrors server)

| Field | Rule | Persian message |
|---|---|---|
| full name | 3–80 chars, letters/spaces/ZWNJ, no digits | نام و نام خانوادگی را کامل وارد کنید. |
| mobile | normalizes to `^09\d{9}$` | شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۱۲۳۴۵۶۷ |
| email (optional) | basic RFC 5322 subset, ≤ 254 | ایمیل معتبر نیست. |
| password | 8–72, ≥1 letter, ≥1 digit | رمز عبور باید حداقل ۸ کاراکتر و شامل حرف و رقم باشد. |
| confirm | equals password | تکرار رمز عبور مطابقت ندارد. |
| terms | true | برای ادامه، قوانین را بپذیرید. |
| OTP | 6 digits | کد تأیید باید ۶ رقم باشد. |
| account type | one selected | نوع حساب را انتخاب کنید. |

## 8. Data impact

New tables (backend, F-002 implementation):

- `accounts`: id, mobile (unique, canonical), email (unique, nullable), password_hash, full_name,
  account_type, status, locale, carrier_kyc_status, failed_login_count, locked_until,
  terms_version, terms_accepted_at, created_at, updated_at.
- `sessions`: id, account_id, refresh_token_hash, user_agent, ip_hash, created_at, expires_at,
  revoked_at, last_seen_at.
- `otp_challenges`: id, account_id/mobile, purpose, code_hash, attempts, expires_at, consumed_at,
  created_at; index on (mobile, purpose, created_at).
- `auth_events`: append-only audit of login/OTP/lockout events with redacted identifiers.

Constraints: unique mobile, unique email when not null, check status values, check
`failed_login_count >= 0`. No cascade deletion of `auth_events`.

## 9. Security and privacy

- Argon2id hashing with tuned parameters; rehash on parameter upgrade.
- OTP: 6 random digits from a CSPRNG, hashed, 2-minute TTL, 5 attempts, resend cooldown.
- Rate limits: login per mobile/IP, OTP request per mobile/IP, verification per challenge.
- Generic credential errors; no account enumeration on login or reset.
- Session cookies: `HttpOnly`, `Secure`, `SameSite=Lax`, scoped path; CSRF token for mutations.
- Full mobile is never written to logs raw; redact to `09*******67`.
- Terms acceptance recorded with version and timestamp.
- No sensitive data in analytics or error reports.
- Security review required before production; see ADR-0008.

## 10. Edge cases

- Persian/Arabic digits, `+98`, spaced numbers, leading/trailing spaces.
- Duplicate registration while an OTP is pending.
- OTP requested for an unregistered mobile (must still return `202`).
- OTP entered after expiry or after 5 failed attempts.
- User changes mobile after requesting OTP.
- Double-click submit; slow network; retry after timeout.
- Browser back from OTP step; page refresh loses challenge → offer resend.
- Session expiry during form submission.
- Screen reader announces countdown without flooding; `aria-live="polite"`.
- Right-to-left rendering of phone numbers and Latin emails (use `dir="ltr"` on those inputs).
- Caps Lock indicator, paste into password fields, password managers.
- Very small screens (360×640) and 200% zoom.

## 11. Acceptance criteria

1. **Given** a visitor on `/register`, **when** they choose «فرستنده», enter a valid name, mobile,
   password, and accept terms, **then** an OTP step appears with a 60-second resend countdown.
2. **Given** a pending OTP, **when** the user enters the correct code, **then** the account becomes
   active and the user lands on the home page with a shipper context.
3. **Given** an existing mobile, **when** registration is submitted, **then** a Persian
   "already registered" error appears with a link to login and the form values are preserved.
4. **Given** invalid input in any field, **when** the user submits, **then** an error summary and
   inline messages appear, focus moves to the first invalid field, and no request is sent.
5. **Given** correct credentials, **when** the user logs in, **then** a session is established, a
   busy state was visible during the request, and the user is redirected by role.
6. **Given** wrong credentials, **when** the user logs in, **then** a generic Persian error appears
   and the password field is cleared; the mobile is preserved.
7. **Given** the account is locked, **when** the user logs in, **then** the message states the retry
   time in Persian and submit remains disabled until then.
8. **Given** a keyboard-only user, **when** navigating the login and registration forms, **then**
   all controls are reachable in logical order with visible focus.
9. **Given** the network is offline, **when** submitting, **then** the form is preserved and a retry
   action is offered.
10. **Given** a carrier completes registration, **when** verification succeeds, **then** the UI
    routes toward KYC onboarding and does not present assignment actions.

## 12. Delivered demo slice (2026-11-17, updated 2026-11-24)

> **Current-phase override (2026-11-24):** `standalone/login.html` no longer loads `assets/app.js`
> and no longer accepts seeded mobiles. It contains an inline script with
> `TEST_USERNAME = 'admin'` and `TEST_PASSWORD = '1234'`. On submit it shows
> `window.alert('ورود با موفقیت انجام شد')` or `window.alert('نام کاربری یا رمز عبور اشتباه است')`;
> it creates no session and does not redirect. The Login row below and the earlier login
> verification bullets describe the account flow that remains in `app.js` for future work and for
> registration/dashboard, not the current login page.

The current delivery is a dependency-free browser demo, intentionally not the production
implementation. It runs by opening `standalone/login.html` directly (or from any static server) and
uses no npm package, bundler, CDN, or network request.

| Item | Delivered behaviour |
|---|---|
| Login (current page) | Username `admin` / password `1234` hardcoded in inline JavaScript, password show/hide, native `alert` success/failure messages, no storage or network |
| Login (legacy `app.js`, not loaded by the page) | Persian/Arabic digit normalization, inline validation, busy state, generic invalid-credentials error, five-failure lockout, pending/suspended messages, remember-me session, role-aware redirect |
| Registration | Shipper/carrier role choice, full name/mobile/optional email/password/confirmation/terms validation, password-strength meter, duplicate-mobile message with login link, pending account creation |
| OTP | Six-box input with auto-advance, backspace, arrow keys, paste normalization, masked mobile, 60-second resend countdown, five-attempt limit, fixed demo code `123456`, edit-mobile path, `?verify=<mobile>` deep link |
| Session | Session guard on `dashboard.html`, greeting/name/mobile/role rendering, role-specific cards, logout and storage cleanup |
| Accessibility | Semantic labels, `aria-invalid`, `aria-describedby`, `role="alert"`, focus to first invalid field, keyboard-operable OTP boxes and toggles |

Manual browser verification performed on Chromium (viewport 1250×875 and 1328×848; login re-checked
at 1000 px):

- current login page: `admin`/`1234` → success alert text; wrong password and wrong username →
  failure alert text; password cleared on failure; only the inline script is loaded;
- earlier account-login implementation: invalid login focus/error placement; shipper and carrier
  login; remember-me persistence; logout and unauthenticated dashboard redirect;
- five wrong passwords → lockout message, including the correct password rejected while locked;
- shipper and carrier registration → OTP → role-specific dashboard; duplicate mobile with Persian
  digits and spaces rejected; `?verify` deep link and edit-mobile path;
- OTP auto-advance, Persian-digit paste, five-attempt limit, resend re-enable, countdown text;
- no duplicate element IDs; all inputs have labels; no horizontal overflow at tested widths.

Not delivered in this slice: backend endpoints, real SMS/OTP, Argon2id hashing, HttpOnly cookie
sessions, CSRF, rate limiting, password reset delivery, automated test suites, axe audit, an error
summary region, and an explicit offline-retry control. Those remain required by the production
acceptance criteria below.

## 13. Test strategy

- **Unit:** mobile normalization, password policy, name validation, strength scoring, error mapping,
  countdown formatting, Persian digit conversion.
- **Component:** field errors and `aria` attributes, submit disabled states, OTP flow, resend
  countdown, generic login error, duplicate-mobile handling, role redirect.
- **Integration (backend):** registration, duplicate mobile, OTP expiry/attempts, concurrent verify,
  login lockout, session cookie attributes, CSRF rejection, logout revocation.
- **Contract:** request/response schemas and error envelope.
- **E2E:** shipper registration → OTP → home; carrier registration → KYC route; login/logout.
- **Security:** enumeration, brute force, rate limits, cookie flags, CSRF, password storage.
- **Accessibility:** automated axe pass plus keyboard walkthrough.

For the delivered standalone demo, only a manual Chromium walkthrough of the listed flows has been
performed. No Vitest/pytest/Playwright/axe suite was installed or executed, because the task
explicitly excluded package installation. Automated coverage is required before treating the
production slice as Done.

## 14. Dependencies and open questions

Dependencies: F-001 (scaffold), F-014 (SMS adapter for real OTP), ADR-0008 finalization.

Open questions:
1. Is email required for corporate shippers?
2. Should login accept email as an alternative identifier?
3. Are 12-hour / 30-day session lifetimes acceptable, or is a shorter security-first default
   required?
4. Which SMS provider and OTP message template are approved?
5. Should carrier registration collect company name and national ID up front, or defer to KYC?
6. What is the exact terms/privacy version and text?

## 15. Definition of Ready

- [x] Task-List entry and unique ID.
- [x] SPEC and PLAN exist.
- [x] Journeys and acceptance criteria are testable.
- [x] Dependencies and non-goals explicit.
- [x] Data/API/security impact identified.
- [x] ADR-0008 recorded (status: Proposed; finalize before backend).
- [x] Test strategy defined.
