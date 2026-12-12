# Plan 01 · Walking skeleton

**Purpose:** the first build increment. A thin, end-to-end, deployable slice of the pilot that proves the architecture (modulith, outbox, SSE, canonical HIS events, weighted ordering) against a mocked HIS before any vendor dependency is settled. Everything here is tagged *Skeleton* in the requirement register ([spec/00 §5](../spec/00-overview.md)).

## 1. The slice

```
his-mock emits SIU + ADT ──► Appointment, Patient stored
        │
kiosk check-in by MRN ──► Visit CHECKED_IN, CLINIC step ACTIVE, ticket A0001, tracker token
        │
patient tracker (SSE) ──► position, estimate, journey
        │
staff-web call-next ──► entry CALLED ──► TV + door show A0001 ──► tracker "your turn"
        │
staff-web serve-complete ──► step DONE ──► his-mock logs SIU^S14 payload
        │
his-mock emits RDE ──► PHARMACY entry (SCREENING) auto-created
        │
pharmacy console mark-ready ──► eligible ──► call to counter 2 ──► done ──► Visit COMPLETED
        │
GET /admin/kpi/summary ──► check-ins 1, door-to-doctor, pharmacy TAT
```

Two patients (one A, one P) prove the weighted order in the demo.

## 2. In and out

| In the skeleton | Stubbed or out |
|---|---|
| `qms-core` with modules visit, journey (DEPENDENCY, LAST), queue (ordering, call/recall/skip/no-show/serve), display (SSE), analytics (summary), admin (seed only) | Admin UI, reports, heatmap, alerts |
| `his-adapter` in `mock` profile: fixtures → canonical events; outbound logged as SIU^S14 text | Real HL7 (Camel), CDC, FHIR facade |
| `notification-worker` consuming events and logging; Web Push if time allows (T-13) | SMS gateway, reminders, templates UI |
| Kiosk (MRN or QR entry, ticket screen), patient tracker, TV display, door display | MyKad reader, audio clips, edge node (languages: BM and EN only; Mandarin and Tamil removed from scope on 11 Dec 2026) |
| Temporary `staff-web`: clinic panel and pharmacy console | Vaadin 7 screens, counter console, find-my-ticket, my appointments, self check-in |
| Dev login JWT, device keys, patient tokens with expiry | CAS 3.6, IP allow-lists, geofence |
| PostgreSQL, Redis, RabbitMQ, Prometheus, Grafana in Compose | MyGovCloud deployment, backups, k3s |
| GitLab CI: build, unit and integration tests, Trivy | Argo CD, SonarQube gates |

## 3. Repository layout

```
hqs/
  backend/
    pom.xml                      parent: Spring Boot 4.1.x BOM, toolchains (25 / 8)
    qms-api/                     openapi.yaml, event schemas (JSON Schema), codegen for server stubs and qms-client
    qms-core/                    Spring Modulith app; Flyway; modules visit, journey, queue, display, analytics, admin
    his-adapter/                 Spring Boot app; profiles: mock (skeleton), hl7, cdc
    notification-worker/         Spring Boot app; consumers; providers: log, webpush, sms
    qms-client/                  Java 8 library generated from qms-api; no Spring, no jakarta
  frontend/
    nx.json, package.json
    apps/kiosk, apps/patient, apps/tv-display, apps/door-display, apps/staff-web
    libs/api (generated), libs/sse, libs/ui, libs/i18n
  his-vaadin/
    README.md                    how a Vaadin 7 view uses qms-client; one sample view
  infra/
    docker-compose.yml           postgres, redis, rabbitmq, prometheus, grafana, qms-core, his-adapter, notification-worker, frontends via nginx
    .env.example, grafana/dashboards/
  docs/
  .gitlab-ci.yml
```

## 4. Stack pins

| Layer | Pin | Note |
|---|---|---|
| Java | 25 LTS (fallback 21) | [ADR-0002](../adr/0002-maven-toolchains-java25-core-java8-client.md) |
| Spring Boot | 4.1.x (4.2 if GA at scaffold time) | Spring Modulith 2.1.x matches 4.1 |
| Build | Maven 3.9, toolchains plugin, Flyway, Testcontainers | |
| Database | PostgreSQL 16 | |
| Cache and Pub/Sub | Redis 7 | projection only |
| Messaging | RabbitMQ 4 | topic exchanges `his.events`, `qms.events`, `qms.outbox` |
| Frontend | Angular 22, Nx current, Node 22 LTS, `@angular/pwa` | [ADR-0013](../adr/0013-nx-monorepo-angular-apps.md) |
| Observability | OpenTelemetry Java agent, Prometheus, Grafana | |
| Contract | OpenAPI 3.1 in `qms-api`; openapi-generator for Angular client and Java 8 client | |

## 5. Build steps and acceptance tests

Each step ends with its acceptance test green in CI. `T-nn` ids are referenced from [spec/11](../spec/11-traceability.md).

| Test | Step | Scope | Acceptance |
|---|---|---|---|
| T-01 | 1 | Repo scaffold: Maven parent and modules, Nx workspace, Compose with PostgreSQL, Redis, RabbitMQ; CI pipeline skeleton | `mvn -q verify` and `nx run-many -t build` pass; `docker compose up` healthy; `qms-client` builds on JDK 8 |
| T-02 | 2 | `qms-core` Modulith skeleton; Flyway V1 (facility, station, service_point, patient, appointment, his_order, visit, journey_step, queue_entry, ticket_sequence, call_event, patient_token, outbox_event, audit_log); seed HSI with LAB-01, CLN-ORT, PHM-OP and two rules | Modulith verification test passes; seed present after start |
| T-03 | 3 | Canonical event contract in `qms-api`; `his-adapter` mock profile publishing MSG-01, MSG-02, MSG-06 from fixtures; core consumers idempotent | `POST /mock/emit/siu` creates an Appointment and a PLANNED Visit; repeating the same control id changes nothing |
| T-04 | 4 | Check-in use case: API-D02 and API-P02; journey build for appointment-only visits; ticket allocation; patient token | Check-in returns ticket A0001 and a token; second check-in the same day returns 409 with the same token; two parallel check-ins never share a number |
| T-05 | 5 | Journey engine v0: DEPENDENCY and LAST from rules in the database; step advancement on DONE | Appointment CLINIC + ORM → steps [LAB, CLINIC]; RDE → PHARMACY appended with dependency on CLINIC |
| T-06 | 6 | Outbox table, relay to RabbitMQ and Redis Pub/Sub; SSE endpoints API-P04, API-D04, API-D06, API-S02 with `Last-Event-ID` replay and heartbeat | A client disconnected during five events receives exactly those five on reconnect |
| T-07 | 7 | Staff commands API-S03 to API-S08 with weighted ordering, `MAX_CALLS`, audit rows | Given A joined 09:20 and P joined 09:29, call-next at 09:41 returns P; third recall yields NO_SHOW; audit row per command; p95 call-next < 200 ms locally |
| T-08 | 8 | Dev JWT (API-S20), role and station guard, device key filter, patient token expiry | Missing credentials → 401; wrong station → 403; token after `TOKEN_EXPIRY` → 410 |
| T-09 | 9 | Frontend: kiosk (MRN or QR → ticket screen) and patient tracker on SSE, BM and EN | Tracker position updates within 2 s of a call-next; works at 390 px width |
| T-10 | 10 | Frontend: TV display and door display with polling fallback | TV shows "Now calling" and three recent within 2 s; shows numbers only; switches to polling when the stream is closed |
| T-11 | 11 | `staff-web`: clinic call panel (SCR-11 flow) and pharmacy console (SCR-13 stages) | The whole slice is drivable from a browser without curl |
| T-12 | 12 | RDE → pharmacy auto-queue (API-S17 stages, eligibility); serve-complete publishes MSG-11; mock logs SIU^S14 | After RDE the pharmacy column shows the ticket in SCREENING; after READY it can be called; mock log contains the SIU^S14 payload with Visit ID and timestamps |
| T-13 | 13 | `notification-worker` consumes `entry.called` and `five_left`, logs without PII; optional Web Push with VAPID | One log line per event with visit id only; if push enabled, the tracker receives a notification on call |
| T-14 | 14 | KPI summary API-A10 from CallEvent; OpenTelemetry → Prometheus → Grafana dashboard; CI with tests and Trivy | Summary shows check-ins and median door-to-doctor for the demo data; dashboard renders; pipeline green |

Order is strict for steps 1–8; steps 9–11 may run in parallel with 6–8 once the API contract (step 3) is published.

## 6. Demo script

1. `POST /mock/emit/adt` for HSI10255 (Nur Aina) and HSI10241 (Ahmad Sabri, 68); `POST /mock/emit/siu` CLN-ORT 10:00 for both.
2. Kiosk: check in Nur Aina → A0001; open her tracker: position 1 at CLN-ORT.
3. Kiosk: check in Ahmad Sabri → P0001; his tracker shows 1 ahead.
4. Wait or adjust clock so P has waited ≥ half of A's wait; staff-web Room 3 *Call next* → **P0001** (weighted order). TV and door update; Ahmad's tracker shows "Your turn, Room 3".
5. *Call next* again → A0001. *Done* on P0001 and A0001.
6. `POST /mock/emit/rde` for Nur Aina → pharmacy console shows A0001 in Screening. *Start preparing*, *Mark ready*, *Call next to counter 2*, *Done*.
7. Nur Aina's tracker shows "Visit complete" with times. `GET /mock/outbound` lists two SIU^S14 payloads.
8. `GET /admin/kpi/summary` → check-ins 2, done 1, door-to-doctor median, pharmacy TAT.

## 7. Definition of done

- All T-01 to T-14 green in CI; Compose stack starts from a clean clone with one command.
- The demo script runs end to end in under 10 minutes by someone who did not build it.
- No `jakarta.*`, Spring or Vaadin dependency in `qms-client`.
- Spec ids referenced in code comments where behaviour is implemented (`REQ-`, `EC-`), so the traceability table can gain a *Code* column later.

## 8. Team and duration

Target: roadmap weeks 7–10 with two backend developers and one frontend developer, overlapping with the Vaadin screen work once OQ-01 is settled. Effort is drawn from the build phase allocation in [02-roadmap-24w.md](02-roadmap-24w.md).

## 9. Risks specific to the skeleton

| Risk | Mitigation |
|---|---|
| Spring Boot 4.x or Modulith 2.x incompatibilities with chosen libraries | Pin versions at scaffold; keep the dependency set small |
| Weighted ordering hard to test with real time | Inject a `Clock`; tests use fixed timestamps (T-07) |
| SSE through the local nginx proxy buffers events | Disable proxy buffering for stream paths; test in T-06 |
| Angular 22 and Nx version churn | Lock versions in `package.json`; renovate monthly |

## 10. Build status (6 December 2026)

The skeleton was built on 6 December 2026, ahead of the roadmap slot (weeks 7–10), with the HIS mock standing in for the HIS. First cells link to the step definitions in §5.

| Step | Status | Evidence and remaining gaps |
|---|---|---|
| [T-01](#5-build-steps-and-acceptance-tests) | Done | `mvn verify` green for the five Maven modules; `qms-client` compiles with `--release 8` and its enforcer rule bans Spring and jakarta; `docker compose up --wait` reports all five infrastructure containers healthy; `nx run-many -t lint,test,build` passes 19 tasks; `.gitlab-ci.yml` is written but has not yet run on a GitLab runner |
| [T-02](#5-build-steps-and-acceptance-tests) | Done | Modulith structure test passes (nine modules, `shared` and `security` open); Flyway V1 schema and V2 seed with eight HSI stations and the dev devices |
| [T-03](#5-build-steps-and-acceptance-tests) | Done | mock endpoints `/mock/emit/{adt,siu,orm,rde,charge}` and `/mock/scenario/demo`; a repeated control id changes nothing (`WalkingSkeletonIT`, step 1) |
| [T-04](#5-build-steps-and-acceptance-tests) | Done | check-in returns A0001 and a tracker token; a second check-in answers 409 `ALREADY_CHECKED_IN` with the ticket; concurrency relies on the `ticket_sequence` upsert and is not yet load-tested |
| [T-05](#5-build-steps-and-acceptance-tests) | Done | DEPENDENCY, LAST and CONDITIONAL rules from the database; RDE appends PHARMACY after CLINIC (step 4); LOAD_BALANCE and VIRTUAL_QUEUE are pilot scope |
| [T-06](#5-build-steps-and-acceptance-tests) | Done | outbox relay to RabbitMQ with in-process SSE fan-out; `Last-Event-ID` replay checked by hand against the running core; heartbeat 15 s; an automated "exactly five events on reconnect" test is still to be written |
| [T-07](#5-build-steps-and-acceptance-tests) | Done | weighted order (A waited 21 min, P 12 min, P is called) and `MAX_CALLS` no-show on the third recall (step 3); audit row per command; the p95 latency figure has not been measured |
| [T-08](#5-build-steps-and-acceptance-tests) | Done | 401 without credentials, device key check, dev JWT roles (step 5); the 410 token-expiry case is not yet covered by a test |
| [T-09](#5-build-steps-and-acceptance-tests) | Done | kiosk (8 specs) and patient tracker PWA (12 specs); the Playwright run drives both at 768 px and 390 px and sees the tracker switch to "your turn" within 2 s of call-next |
| [T-10](#5-build-steps-and-acceptance-tests) | Done | TV and door apps (9 + 9 specs); the Playwright run sees "now calling" within 2 s, checks that no name or MRN is rendered, and forces the polling fallback by blocking the stream |
| [T-11](#5-build-steps-and-acceptance-tests) | Done | `staff-web` dev login, call panel (SCR-11) and pharmacy console (SCR-13), 16 specs; the whole slice is driven from the browser by the Playwright run; row Call and Transfer deferred to the pilot |
| [T-12](#5-build-steps-and-acceptance-tests) | Done | pharmacy stages and eligibility (step 4); the mock records `qms.visit.*` rows with the QMS visit id, ticket and timestamps (demo step 7) |
| [T-13](#5-build-steps-and-acceptance-tests) | Done | worker logs one line per `entry.called` and `five_left` with the visit id only; Web Push stays disabled |
| [T-14](#5-build-steps-and-acceptance-tests) | Partly | KPI summary works on demo data; `/actuator/prometheus` exposes metrics and Prometheus scrapes `host.docker.internal`; the Grafana dashboard is provisioned but not visually checked; tracing and the CI run are outstanding |

Browser run: `e2e/` holds a Playwright test that drives the whole slice through the five apps against the Compose stack and writes a BM report with screenshots and a PDF; the run of 6 December 2026 (41 steps, 37 checked, all passing) is kept under `docs/test-reports/2026-12-06-walking-skeleton/`. It found and led to fixes for: the nginx image serving every file as `application/octet-stream`, the kiosk not showing the age-derived "Warga emas" category before check-in, and the TV ticket overflowing its card with four columns.

Defects found and fixed while running the slice against real infrastructure: the outbox relay re-sent every event each second because its transaction never committed (self-invoked `@Transactional`), the third recall rolled back its own no-show, SSE responses did not flush headers until the first heartbeat, and `qms.visit.step_completed` lacked the visit id. Known gaps: `station.status` (EV-12) is never published because the skeleton has no pause or close command; the surefire fork lingers 30 s after the tests.
