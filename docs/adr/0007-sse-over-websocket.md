# ADR-0007: Use Server-Sent Events for displays, trackers and staff streams, not WebSocket

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** architecture

## Context and problem

TVs, door displays, the patient tracker and staff screens need one-way, near-real-time updates (NFR-03) through hospital networks and proxies that are often hostile to long-lived bidirectional connections. Commands already travel as REST POSTs.

## Decision

We will deliver live updates with Server-Sent Events over HTTP, with `id` = outbox `seq` for `Last-Event-ID` resume, a 15 s heartbeat, and a polling fallback endpoint for every stream. Vaadin screens inside the HIS use Vaadin `@Push` fed server-side from the same stream (or polling). WebSocket is not used in the pilot.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) SSE + polling fallback | Plain HTTP; automatic reconnect with resume; works through proxies and the gateway | One-way only (commands are REST anyway) |
| B WebSocket | Bidirectional; lower overhead | Proxy and firewall friction in hospital networks; custom reconnect and replay |
| C Polling only | Simplest | 5–10 s latency and load; kept only as fallback |

## Consequences

- Positive: devices recover from network drops without losing calls (T-06, T-10).
- Negative or accepted risk: browsers limit concurrent HTTP/1.1 connections per host; mitigated by HTTP/2 at the gateway and one stream per page.
- Follow-up: edge node relays SSE to displays during cloud outages (NFR-09).

## References

- spec/04-api.md §6.
