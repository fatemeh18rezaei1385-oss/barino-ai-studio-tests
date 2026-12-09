# ADR-0001: Start with a Modular Monolith

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Barino is an early-stage cargo delivery and settlement platform. Core workflows — assignment,
delivery proof finalization, cheque allocation — require strongly consistent transactions across
several aggregates. The team needs rapid iteration, simple deployments, and a small operational
surface. At the same time, the domain has clear seams (identity, parties, catalog, shipments,
dispatch, evidence, finance, disputes, notifications, admin) that may justify extraction later.

## Decision

Build the backend as a **modular monolith**: one FastAPI application, one primary relational
database, and explicit domain modules with their own application services, domain models,
repositories, and public interfaces.

Rules:

- A module owns its tables; other modules must not query them directly.
- Cross-module communication uses application-service calls or domain events written to the
  transactional outbox.
- No cyclic module dependencies. Shared primitives (money, phone, time, IDs) live in a small
  `core`/`shared` package with no domain knowledge.
- Evidence and finance modules are isolated because their invariants are the most sensitive.

Do not introduce microservices in the initial releases.

## Consequences

- Simpler deployment, debugging, and transactional consistency.
- One database transaction can atomically finalize a delivery proof, update the shipment, and enqueue
  notifications.
- Module boundaries preserve a future extraction path without paying distributed-systems cost now.
- Discipline is required to prevent the monolith from becoming a ball of mud; enforce boundaries in
  code review and import-linter checks.
- A service extraction requires a new ADR supported by measurable scaling or organizational needs.
