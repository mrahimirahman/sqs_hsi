# 09 · Non-functional requirements and operations

**Owns:** provisional non-functional requirements (`NFR-nn`, to be mapped to the SRS), service levels, offline behaviour, observability, backup and the operational runbook list. Security controls are in [08](08-security-pdpa.md); environments and pipelines in [plan/04](../plan/04-environments-cicd.md).

## 1. Non-functional requirements (provisional)

| Id | Area | Requirement | Target (pilot) | Target (whole hospital) | Verified by |
|---|---|---|---|---|---|
| NFR-01 | Availability | QMS core and displays available during facility opening hours (07:00–18:00) | 99.0 % monthly | 99.5 % monthly | Uptime from synthetic checks |
| NFR-02 | Latency: staff commands | call-next, recall, serve-complete | p95 ≤ 300 ms server side, ≤ 1 s end to end in the HIS screen | same | Load test T-07; APM |
| NFR-03 | Latency: propagation | A call appears on TV, door and tracker | ≤ 2 s after the command (SSE); ≤ 10 s on polling fallback | same | T-09, T-10 |
| NFR-04 | Latency: check-in | Kiosk or self check-in response | p95 ≤ 2 s | same | T-04 |
| NFR-05 | Throughput | Check-ins and staff commands | 1,500 check-ins/day, peak 250/hour, 5 stations, 30 concurrent service points | 10,000/day, peak 1,200/hour, 40 stations | Load test with the canonical scenario ×N |
| NFR-06 | Concurrency | Open SSE streams | 500 (trackers + devices) | 5,000 | Soak test |
| NFR-07 | Data durability | No lost state transition once acknowledged | RPO 15 min (PITR), RTO 4 h | RPO 5 min, RTO 2 h | Restore drill each quarter |
| NFR-08 | Offline: kiosk | When the API is unreachable the kiosk shows "Please go to the counter" within 5 s and recovers automatically | required | required | Chaos test |
| NFR-09 | Offline: displays | TV and door fall back to polling the edge node; the edge serves the last known state and cached audio for up to 4 h | required (edge in pilot) | required | Chaos test |
| NFR-10 | Offline: staff screens | Vaadin screens show a connection banner and keep the last queue list read-only when the API is down | required | required | Chaos test |
| NFR-11 | Offline: HIS | Queues continue without the HIS; outbound events buffer (EC-04) | required | required | T-03 variant |
| NFR-12 | Observability | Traces, metrics and structured logs for every service with request correlation; dashboards for queue health, HIS link, notifications | required | required | Review |
| NFR-13 | Alerting | Alerts for DLQ growth, HIS silence > 10 min in opening hours, SSE fan-out lag > 5 s, station occupancy ≥ `HOLD_ON`, failed notifications > 5 % | required | required | Alert tests |
| NFR-14 | Accessibility | Patient apps meet WCAG 2.1 AA; kiosk touch targets ≥ 44 px; contrast ≥ 4.5:1; screen-reader labels | required | required | axe audit, manual |
| NFR-15 | Languages | BM and EN everywhere; Mandarin and Tamil on kiosk, PWA and audio | required | required | Review |
| NFR-16 | Browser support | PWA: iOS 16.4+ Safari, Android Chrome and Samsung Internet (last 2 years), desktop evergreen; kiosk and displays: Chromium kiosk mode | required | required | Device lab |
| NFR-17 | HIS compatibility | `qms-client` compiles and runs on Java 8 with no transitive dependency on `jakarta.*`, Spring or Vaadin | required | required | CI build on JDK 8 |
| NFR-18 | Time | All servers and devices synchronised by NTP; server time is authoritative (EC-16); facility timezone Asia/Kuala_Lumpur | required | required | Monitoring |
| NFR-19 | Maintainability | Spring Modulith boundaries verified in CI; unit and integration coverage ≥ 70 % on `qms-core`; contract tests for the HIS adapter and the OpenAPI spec | required | required | CI gates |
| NFR-20 | Capacity data | KPI queries over 12 months return in ≤ 5 s | required | required | Query test |
| NFR-21 | Security | Controls in [08](08-security-pdpa.md); OWASP ASVS level 2 for the public API | required | required | Security review, Trivy, Sonar |
| NFR-22 | Supportability | Hypercare 4 weeks after cutover with on-site presence; runbooks for every alert | required | required | Review |

## 2. Service levels and error budgets

| Service | SLI | SLO (pilot) |
|---|---|---|
| Staff command API | Success rate of 2xx/4xx vs 5xx | 99.9 % |
| SSE fan-out | Events delivered within 2 s | 99 % |
| Tracker page | Load within 3 s on 4G | 95 % |
| HIS inbound | Messages applied within 60 s of receipt | 99 % in opening hours |
| Notifications | Push or SMS sent within 90 s of trigger | 98 % |

## 3. Degraded modes

| Failure | Behaviour | Recovery |
|---|---|---|
| Cloud unreachable from the hospital | Kiosk: counter mode (NFR-08). TV/door: edge node serves last state and plays cached clips (NFR-09). Staff: read-only banner (NFR-10). Tracker: still works from outside the hospital. | Automatic on connectivity; edge re-syncs from the outbox |
| Redis down | Ordering still computed in core; projections rebuilt on restart; SSE clients receive EV-01 snapshots | Automatic |
| RabbitMQ down | Outbox keeps events; relay resumes; HIS events queue on the vendor side | Automatic |
| PostgreSQL primary down | Failover to replica (RTO 4 h pilot, automated later) | Runbook RB-03 |
| HIS down | EC-04 | Monitor alert; manual station adds |
| SMS gateway down | Notifications FAILED; alert; TV and door remain | Retry when the gateway returns |

## 4. Observability

- OpenTelemetry SDK in every Java service and the Angular apps (web vitals, API errors); traces sampled 10 % (100 % for errors); exported to the platform collector → Prometheus and Grafana (traces to Tempo or Jaeger).
- Dashboards: *Queue health* (entries by state per station, call latency, occupancy, holds), *HIS link* ([05 §10](05-his-integration.md) metrics), *Notifications* ([07 §6](07-notifications.md)), *Platform* (JVM, DB, Redis, MQ), *Devices* (heartbeats, offline minutes).
- Logs: JSON, with `request_id`, `facility`, `station_id`, `actor` (id only); never IC, name or phone ([08 §6](08-security-pdpa.md)).
- Business metrics are derived from CallEvent, not from logs.

## 5. Backup and recovery

- PostgreSQL: continuous WAL archiving with point-in-time recovery; nightly logical dump kept 30 days; quarterly restore drill into the UAT environment.
- Redis is a projection and needs no backup; RabbitMQ queues are durable but short-lived (outbox is the source of truth).
- Configuration (stations, rules, templates) exported to the repository after each change through API-A01..A05 so an environment can be rebuilt from code.

## 6. Runbooks (to be written during the build phase)

| Id | Runbook |
|---|---|
| RB-01 | HIS interface silent or DLQ growing |
| RB-02 | Station over capacity, virtual hold engaged |
| RB-03 | Database failover and restore |
| RB-04 | Device offline (kiosk, TV, door, edge) |
| RB-05 | Notification failures and SMS gateway issues |
| RB-06 | Rotate device keys, JWT keys, VAPID keys, gateway credentials |
| RB-07 | End-of-day sweep did not run; visits left open |
| RB-08 | Rollback to iQMS for one clinic ([12](12-migration-iqms.md)) |

---
*Requirements covered: REQ-27 (offline), REQ-31 (capacity of KPI queries), NFR-01..NFR-22 (definitions).*
