# ADR-0006: Compute queue order in qms-core; use Redis only as a projection

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** architecture, data

## Context and problem

Ordering is weighted by waiting time (`effective_wait = weight × elapsed`, [spec/02 §3](../spec/02-queue-algorithm.md)), so relative positions drift with time: a static score in a Redis sorted set cannot stay correct. Staff commands need an authoritative, auditable answer to "who is next"; displays and trackers need a cheap, frequently read view.

## Decision

We will compute the order in `qms-core` from the station's WAITING set (a few hundred rows at most) on every call-next and state change, under the station's row lock, and write the resulting rank to Redis sorted set `q:{station}` as a projection, refreshed on each event and every `PROJECTION_TICK_SEC`. Call-next always uses the freshly computed order, never the projection.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Compute in core, project to Redis | Correct under weighting; one source of truth; cheap reads | Recompute cost per event (small sets) |
| B Redis sorted set as the queue (score = joined_at ÷ weight) | O(log n) reads and writes | Weighted drift makes the score wrong over time; Redis becomes a source of truth without durability |
| C Database query ordering on every read | Always correct | Hot reads from displays and trackers hit PostgreSQL |

## Consequences

- Positive: the algorithm is testable in plain Java (T-07); Redis loss only degrades display freshness.
- Negative or accepted risk: projection lag up to `PROJECTION_TICK_SEC` for time-only changes; acceptable for displays.
- Follow-up: metrics on recompute time per station.

## References

- spec/02-queue-algorithm.md.
