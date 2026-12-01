# ADR-0008: Authentication, Sessions, and Authorization Model

- **Status:** Proposed — must be finalized before F-002 backend implementation
- **Date:** 2026-11-17

## Context

Barino serves shippers, carriers, recipients without accounts, and privileged internal roles.
Sessions must be safe against XSS and CSRF, revocable, and usable on mobile browsers. Recipients
prove identity through shipment-bound OTP, not accounts.

## Decision

- **Login identifier:** canonical mobile number (`09xxxxxxxxx`) with password. Email is optional for
  notifications only.
- **Verification:** mobile OTP before shipment creation or assignment acceptance. OTPs are hashed,
  bound to a purpose and target, single-use, short-lived, and attempt-limited.
- **Browser sessions:** secure, HttpOnly, `SameSite=Lax` cookies with CSRF tokens for state-changing
  requests. No long-lived credentials in `localStorage`.
- **Refresh/rotation:** short access lifetime; rotating refresh token stored hashed server-side with
  device metadata; logout and administrative suspension revoke sessions.
- **Recipient sessions:** no account. A shipment-bound signing token plus OTP yields a short-lived,
  narrowly scoped session that can only read that shipment's public data and submit one proof.
- **Authorization:** RBAC plus object-level scoping in repositories. Roles: `SHIPPER`, `CARRIER`,
  `DRIVER`, `OPERATOR`, `FINANCE`, `ADMIN`. Administrative and financial actions require explicit
  permissions and are audited.
- **Abuse controls:** rate limits per IP and per identifier, progressive lockout, and alerting on
  anomalous OTP or login patterns.
- **Admin protection:** second factor required for administrator accounts before production launch.

## Consequences

- Frontend must send CSRF tokens and handle `401`/`403` distinctly.
- Public tracking and signing endpoints must be rate-limited and must not reveal whether a token
  belongs to a real shipment beyond the token's own scope.
- Password reset and OTP delivery require the notification adapter; no synchronous provider call
  inside a database transaction.
- The exact cookie names, token lifetimes, and CSRF mechanism must be specified in the F-002 SPEC.
