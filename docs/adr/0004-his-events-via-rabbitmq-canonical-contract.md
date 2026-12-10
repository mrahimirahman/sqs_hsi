# ADR-0004: Exchange HIS data with qms-core as canonical events over RabbitMQ, not REST

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** integration

## Context and problem

`his-adapter` receives HL7 v2 messages (or CDC rows) and must hand `qms-core` patient, appointment, order, prescription and charge changes; `qms-core` must hand back visit events for SIU^S14. The transport must survive either side being down, must deduplicate replays, and must let the skeleton use a mock adapter with no code change in the core.

## Decision

We will publish canonical JSON events (`MSG-01` to `MSG-13`, [spec/05 §4](../spec/05-his-integration.md)) on RabbitMQ topic exchanges `his.events` and `qms.events`. `qms-core` consumes inbound events idempotently and publishes outbound events from its transactional outbox ([ADR-0005](0005-transactional-outbox-single-event-source.md)). REST between adapter and core is limited to health checks.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) RabbitMQ canonical events | Buffering when either side is down; replay; mock and real adapters interchangeable; no HL7 in the core | One more component to run (already needed for the outbox relay) |
| B REST calls adapter → core | Simple to trace | Adapter must implement retry and queueing; core outage drops HIS messages |
| C Shared database | No messaging | Couples schemas; violates the anti-corruption layer |
| D Kafka | Replay by offset, multi-site | Heavier to operate than the pilot needs; revisit for multi-site |

## Consequences

- Positive: outages on either side degrade gracefully (EC-04); the mock adapter uses the identical contract.
- Negative or accepted risk: eventual consistency between HIS and QMS by seconds; acceptable for appointments and orders.
- Follow-up: the event schema lives in `backend/qms-api` with contract tests on both sides (T-03).

## References

- spec/05-his-integration.md; Debezium outbox pattern.
