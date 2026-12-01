# ADR-0003: Delivery Proof and Signature Evidence

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

A cargo platform is trusted only if it can prove what was delivered, to whom, and when. Disputes
about damage, short delivery, or unauthorized handover are common. A mutable "delivered" flag or a
signature stored as an unverified screenshot is not defensible evidence.

Constraints:

- Carriers work on mobile devices with unreliable connectivity.
- Recipients do not have accounts.
- Evidence contains personal data (signature, national ID, location, photos).
- The same proof may be submitted twice because of retries.

## Decision

Model delivery proof as an **immutable, sealed evidence record** produced by a dedicated use case.

1. **Identity binding.** The recipient mobile is verified by an OTP challenge bound to the specific
   shipment. The challenge is single-use, hashed, attempt-limited, and expires quickly.
2. **Capture.** The client captures signer name, relation, national ID (or last four digits if
   policy allows), signature image, signed-at timestamp, device ID, app version, and optional
   consent-based coarse geolocation and photos.
3. **Canonical manifest.** The server builds canonical JSON (sorted keys, UTF-8, no insignificant
   whitespace) including metadata and per-file SHA-256 hashes, then stores a SHA-256 seal of that
   manifest.
4. **Idempotency.** Every capture attempt has a client-generated `client_proof_id`. A unique
   constraint on `(shipment_id, client_proof_id)` guarantees one proof per attempt; retries return
   the original proof.
5. **Atomic finalization.** In one transaction: verify authorization and OTP, verify uploaded files
   and hashes, insert the proof and artifacts, append a `ShipmentEvent(DELIVERED)`, update the
   shipment, and write outbox notifications.
6. **Immutability.** Proof rows and files are never updated or deleted. Corrections create a
   superseding amendment with an operator reason and full audit trail.
7. **Exception path.** A paper POD may be uploaded when the device cannot capture a signature. An
   operator must verify it with a reason before the shipment becomes `DELIVERED`.
8. **Access.** Evidence is served only through short-lived signed URLs after an authorization check;
   every access is audited.

A generic "set shipment status" endpoint is prohibited. `DELIVERED` is reachable only through this
use case.

## Consequences

- Delivery correctness is enforced in one place, with tests for missing OTP, wrong signer, duplicate
  submission, upload mismatch, and storage failure.
- Offline capture is supported by reusing `client_proof_id` and uploading files before finalize.
- The platform stores high-sensitivity data and must implement encryption, retention, and access
  auditing.
- The signature should not be marketed as a legally qualified electronic signature until legal
  review confirms it.
- Hash sealing proves integrity of the stored manifest; it does not by itself prove the signer's
  legal identity — OTP plus KYC/context provides that link.
