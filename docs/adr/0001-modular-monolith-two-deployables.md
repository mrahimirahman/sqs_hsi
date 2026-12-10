# ADR-0001: Build qms-core as a modular monolith with two separate deployables

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi (solution lead); from the technical architecture artifacts of 4–6 Dec 2026
- **Tags:** architecture

## Context and problem

The pilot needs visit, journey, queue, display, analytics and admin behaviour that share one transactional model (a call-next changes an entry, a journey, displays and KPIs at once). Two concerns have a different rhythm: HIS integration (vendor-specific, its own release cycle, likely to change when the HIS is replaced) and notifications (bursty, external gateways, retries). A microservice split across the whole domain would multiply deployment and consistency work for a small team.

## Decision

We will build `qms-core` as a single Spring Boot 4 application structured with Spring Modulith (modules: visit, journey, queue, display, analytics, admin) and deploy two further services from day one: `his-adapter` (Apache Camel 4, Debezium fallback, HAPI FHIR facade later) and `notification-worker` (Web Push, SMS). A module is split out of the core only when it needs a different scaling profile, release cycle or team, failure isolation, or per-hospital deployment.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Modular monolith + 2 deployables | One transaction boundary for queue logic; module boundaries enforced in CI; HIS and notification risk isolated | Core must stay disciplined about module APIs |
| B Full microservices (6–8 services) | Independent scaling and deployment | Distributed transactions for every call-next; heavy ops for a pilot team |
| C Single monolith including HIS and notifications | Simplest deployment | HIS vendor changes and SMS bursts redeploy the queue engine; mixed release cycles |

## Consequences

- Positive: fast local development (one process plus infra); Modulith verification tests keep boundaries honest; the adapter is the only HIS-specific code.
- Negative or accepted risk: a hot module (display fan-out) could pressure the core; mitigated by Redis Pub/Sub and SSE offloading, and by the split criteria above.
- Follow-up: skeleton step T-02 adds the Modulith verification test; `plan/01-walking-skeleton.md` fixes the three deployables.

## References

- Architecture summary artifacts (EN/BM), proposal deck slide "Seni bina"; Spring Modulith 2.1 documentation.
