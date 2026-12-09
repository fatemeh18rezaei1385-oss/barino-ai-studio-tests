# ADR-0002: SQLite for Local Development, PostgreSQL for Production

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Fast local setup is desirable, while production needs robust transactional behavior, partial unique
indexes, row locking, and database-level concurrency guarantees for assignment acceptance, delivery
proof finalization, and cheque allocation.

## Decision

Use SQLAlchemy 2.x and Alembic.

- **SQLite** is the default local development database and may be used for fast portable tests
  (validation, state machines, money/time value objects).
- **PostgreSQL** is mandatory in production and for authoritative integration, migration, locking,
  and concurrency tests.
- Database-specific constructs (partial unique indexes, `FOR UPDATE`, check constraints, triggers)
  are introduced through migrations and isolated behind repositories.

## Consequences

- Application logic should remain portable where practical.
- PostgreSQL-specific constraints and SQL are documented and covered by dedicated tests.
- CI must run a PostgreSQL job for the concurrency suites; SQLite results alone cannot establish
  assignment, POD, or financial correctness.
- Local developers need a containerized PostgreSQL for parity checks, even though the default
  workflow stays fast with SQLite.
- Never use SQLite in production.
