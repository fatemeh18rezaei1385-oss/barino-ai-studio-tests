# ADR-0005: Dispatch Assignment Concurrency

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Dispatch sends a time-bound offer to one or more carriers. Two carriers (or the same carrier twice)
may accept at almost the same moment. A read-then-insert check in application code would let both
succeed, producing two active assignments for one shipment leg.

## Decision

Use a **conditional status update plus a partial unique index**, both in PostgreSQL:

1. Offer acceptance executes:

   ```sql
   UPDATE assignment_offers
      SET status = 'ACCEPTED', accepted_at = now()
    WHERE id = :offer_id
      AND status = 'OFFERED'
      AND expires_at > now();
   ```

   Zero affected rows → `409 OFFER_NOT_AVAILABLE`.

2. In the same transaction, create the `Assignment`.

3. A partial unique index guarantees the invariant at the database level:

   ```sql
   CREATE UNIQUE INDEX uq_active_assignment_per_leg
       ON assignments (shipment_leg_id)
       WHERE status = 'ACTIVE';
   ```

4. The shipment transitions to `ASSIGNED` and a `ShipmentEvent` is appended in the same transaction.

5. Reassignment ends the current assignment (`status = 'ENDED'`, reason) before creating the next.

SQLite cannot enforce the same semantics; the invariant is validated only against PostgreSQL.

## Consequences

- Exactly one carrier wins, even under concurrent accepts; losers receive a stable conflict error.
- No advisory locks or distributed locks are needed at launch.
- Offer expiry is authoritative on the server; device clocks are irrelevant.
- The dispatch UI must handle `409` by refreshing offers, not by retrying blindly.
- Future multi-leg or fleet-level capacity requires a new constraint design and a new ADR.
