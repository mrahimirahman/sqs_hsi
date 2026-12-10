# ADR-0011: Fix the ticket prefix and weight at entry creation; treat later urgency as a flag

- **Status:** Accepted; amended by [ADR-0018](0018-ticket-series-per-issuing-location.md) on 2026-12-08
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** data

## Context and problem

Priority can change during a visit: a doctor marks a case urgent, or a counter upgrades a patient to a priority category. If the ticket number changed, displays, printed slips and the patient's own tracker would disagree, and audit trails would break.

## Decision

> **Amended 8 Dec 2026.** The fixed prefix set A/P/U is replaced by configurable ticket series ([ADR-0018](0018-ticket-series-per-issuing-location.md)). The rule that a number never changes after issue, and that urgency is a flag, still holds.

We will set `prefix` (A, P or U) and `weight` when a QueueEntry is created, from the Visit's category at that moment (INV-6), and never change the ticket number afterwards. Later urgency sets `Visit.urgent = true`; ordering treats the visit as U for current and future entries without renumbering. Later category upgrades at the counter apply the new weight to future entries only; the current entry keeps its number but staff may mark urgent if clinically needed.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Fixed number, urgency flag | Stable identifiers everywhere; simple audit | The displayed prefix may understate priority after an upgrade |
| B Reissue the ticket on change | Prefix always reflects priority | Confuses patients and displays; breaks printed slips |
| C No prefixes, priority only internal | No mismatch possible | Hospital wants visible A/P/U lanes as iQMS users expect |

## Consequences

- Positive: the Visit ID (first ticket number) is stable for the day, which REQ-01 depends on.
- Negative or accepted risk: staff screens must show the urgency flag next to the number; done in SCR-11.
- Follow-up: none.

## References

- spec/02-queue-algorithm.md §3, §8; spec/01-domain-model.md INV-6.
