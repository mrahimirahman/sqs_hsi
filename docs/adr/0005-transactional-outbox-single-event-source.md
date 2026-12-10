# ADR-0005: Use a transactional outbox as the single source of events for SSE, HIS outbound and notifications

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** architecture, data

## Context and problem

One state change (a call-next) must reach the TV, the door display, the patient's tracker, the HIS (SIU^S14) and the notification worker. Writing to Redis, RabbitMQ and SSE directly from the command handler risks partial failure: the database commits but a consumer never hears, or a consumer hears about a rolled-back change.

## Decision

We will write every domain event to an `outbox_event` table in the same transaction as the state change, with a monotonic `seq` per facility. A relay publishes committed events to RabbitMQ (for the adapter and the notification worker) and to Redis Pub/Sub (for SSE fan-out). The outbox `seq` is the SSE event `id`, so clients resume with `Last-Event-ID` and receive exactly the events they missed (INV-11).

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Transactional outbox + relay | Atomic with the state change; replayable; one ordering for all consumers | Relay adds tens of milliseconds of latency; table grows (pruned after 24 h for SSE, 30 days for audit replay) |
| B Publish directly from the handler | Lowest latency | Lost or phantom events on failure |
| C CDC on domain tables (Debezium) | No outbox code | Leaks internal schema into events; heavier infra |

## Consequences

- Positive: NFR-03 and NFR-07 are achievable; devices and trackers reconnect without a full reload.
- Negative or accepted risk: event payloads must be designed, not derived; schema versioning needed.
- Follow-up: T-06 proves replay with `Last-Event-ID`.

## References

- Debezium "Reliable microservices data exchange with the outbox pattern".
