# ADR-0006: UTC Instants, Tehran Business Days, Jalali Presentation

- **Status:** Accepted
- **Date:** 2026-11-17
- **Supersedes:** ADR-0004 (timezone model).

## Context

The product operates in Iran, displays Jalali dates, and must make commitments such as cheque due
dates, pickup windows, and delivery SLAs. Users and operators reason in local civil time. Storing
local times creates ambiguity around midnight, holidays, and any future daylight-saving rule;
storing only Jalali dates makes comparison, sorting, and interoperability error-prone.

Iran currently does not observe daylight saving time, but the system must not hardcode UTC+03:30.

## Decision

- Persist all instants as **UTC `TIMESTAMPTZ`**.
- Store the IANA timezone identifier as configuration (`Asia/Tehran`), never a fixed offset.
- Evaluate business-day rules (cheque due dates, reminders, SLA working hours) in `Asia/Tehran`
  using the timezone database and a configurable holiday calendar.
- Display Jalali dates in the UI and documents; APIs exchange ISO 8601 Gregorian instants.
- Persist Jalali values only as derived presentation fields (for example on a frozen PDF), never as
  the sole representation of a date.
- Define boundary behavior: a date-only business rule (for example "due on 1405-03-12") is converted
  to a Tehran start-of-day instant for comparison, and reminders are computed from that instant.
- Use a maintained timezone library server-side. Do not hand-roll conversions.

## Consequences

- Sorting, range queries, and cross-system integration remain unambiguous.
- UI components must convert for display and must label the timezone where a commitment is shown.
- Tests must cover Tehran midnight boundaries, holiday shifts, and month ends.
- If Iran reintroduces DST, only the timezone database and boundary tests need attention — not
  stored data.
- Jalali date pickers produce a date; the client converts to ISO using the explicit timezone.
