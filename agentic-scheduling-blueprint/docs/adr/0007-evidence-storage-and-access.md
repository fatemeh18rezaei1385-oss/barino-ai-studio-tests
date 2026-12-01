# ADR-0007: Evidence File Storage and Access

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Delivery proofs, pickup photos, paper POD scans, cheque images, and KYC documents are
high-sensitivity files. They must survive device retries, be verifiable, and never leak through
public URLs. Storing them in the application database or web root is unsafe and operationally
painful.

## Decision

- Store files in **private S3-compatible object storage** with server-side encryption.
- Keep only metadata in PostgreSQL: object key, SHA-256, size, content type, purpose, owner,
  created-at, and retention class.
- Key layout: `evidence/{tenant}/{yyyy}/{mm}/{uuid}` and `kyc/{tenant}/{yyyy}/{mm}/{uuid}`. Keys are
  random and never derived from personal data.
- Upload flow: the client requests an upload slot, uploads bytes, and finalizes with the declared
  hash. The server verifies existence, size, and content type (magic bytes), and records the hash.
  Small signature PNGs may be uploaded directly through the API with a strict size limit.
- Download flow: authorization check → short-lived signed URL (minutes) → access record in the
  audit log. No public bucket, no permanent URLs, no raw keys in API responses.
- File names supplied by users are stored as display metadata only and are never used as object
  keys.
- Deleting evidence through product APIs is prohibited. Retention/legal-hold jobs require explicit
  approval and produce an audit record.
- Backups include object storage; restore drills verify both metadata and bytes.

## Consequences

- Evidence access is auditable and revocable.
- Offline clients must retry uploads idempotently and reconcile orphaned objects.
- A local filesystem adapter implements the same port for development.
- CDN caching of evidence is not allowed; response caching must be private.
- Storage cost grows with retention; lifecycle rules must be agreed with legal and finance.
