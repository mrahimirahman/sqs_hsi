# ADR-0008: Identify patients by opaque same-day tokens; no patient accounts

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi; hospital requirement "no app or account for patients"
- **Tags:** security

## Context and problem

Patients must track their queue on their own phone with no installation and no registration (REQ-13). Many are elderly or use shared family phones; any login would cut adoption. At the same time the tracker shows the day's stations, which is health-related information.

## Decision

We will issue opaque, random 128-bit tokens scoped to a Visit or an Appointment, stored only as hashes, delivered in SMS links, kiosk QR codes and printed tickets, and expired at `TOKEN_EXPIRY` on the service date. Recovery of a lost link requires a partial identifier (IC last four digits or MRN) and is rate-limited; the public find-my-ticket lookup returns numbers only.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Capability tokens, same-day | Zero friction; nothing to remember; bounded exposure | A forwarded link shows that visit's journey (EC-22) |
| B OTP login by phone | Stronger binding to a person | SMS cost and friction on every visit; blocks companions |
| C Patient accounts | Persistent history | Registration barrier; PDPA scope grows; out of pilot scope |

## Consequences

- Positive: adoption is maximised; no password or identity store to protect.
- Negative or accepted risk: link forwarding; mitigated by masking, same-day expiry, numbers-only lookups, and no names on anything a stranger can reach.
- Follow-up: T-08 proves expiry and 410 handling.

## References

- spec/08-security-pdpa.md §3–4.
