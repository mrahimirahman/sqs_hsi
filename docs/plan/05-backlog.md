# Plan 05 · Backlog

**Purpose:** epics and stories derived from the requirement register, tagged by delivery increment (Skeleton, Pilot, Later) and sized roughly (S ≤ 2 days, M ≤ 5 days, L ≤ 10 days of one developer). Story ids are stable; estimates are refined at grooming. Requirement ids link to [spec/00 §5](../spec/00-overview.md); test ids to [plan/01](01-walking-skeleton.md). Updated 6 Dec 2026 for the in-house HIS, no iQMS migration and deferred hosting.

## E1 · Platform and scaffold

| Story | REQ / NFR | Tag | Size |
|---|---|---|---|
| E1.1 Maven parent, modules, toolchains; Nx workspace; Compose; CI skeleton (T-01) | NFR-17, NFR-19 | Skeleton | M |
| E1.2 Modulith skeleton, Flyway V1, seed (T-02) | REQ-28 | Skeleton | M |
| E1.3 OpenAPI contract and generated clients (Angular, Java 8) | REQ-35 | Skeleton | M |
| E1.4 OpenTelemetry, Prometheus, Grafana baseline (T-14) | NFR-12 | Skeleton | S |
| E1.5 Dev and UAT environments on project infrastructure; deploy jobs | NFR-01 | Pilot | M |
| E1.6 Production environment per OQ-14 (MyGovCloud or HSI servers), backups, restore drill, alerting | NFR-07, NFR-13 | Pilot | L |

## E2 · HIS integration

| Story | REQ | Tag | Size |
|---|---|---|---|
| E2.1 Canonical event schemas MSG-01..13 and contract tests | REQ-33 | Skeleton | M |
| E2.2 Mock adapter with fixtures and scenario replay (T-03) | REQ-33 | Skeleton | M |
| E2.3 Outbound MSG-10..12 from the outbox; mock renders the outbound payload (T-12) | REQ-34 | Skeleton | S |
| E2.4 HIS code: `his_qms_mirth` table, `QmsOutboxDB` helper, read-only views `v_qms_*`, SQL release script; capture points in `AppReservationsFacade`, `ReservationProcess`, `PatientEncounterProcess` / `PatientEncounterDB`, `CreateLabOrderProcessRemote`, `CreateOrderMedProcessRemote`, `BillDetailDB`, `BillPaymentDB`, `GenerateBilling` ([05 §3](../spec/05-his-integration.md), [ADR-0017](../adr/0017-in-house-his-integration.md)) | REQ-33, REQ-17 | Pilot | L |
| E2.5 Adapter: outbox poller, view reads, dedupe on `txn_id`, ordering, publish MSG-01..08, mark relayed, retry and `txn_sts = 9` handling | REQ-33 | Pilot | M |
| E2.6 Outbound: `qms_visit_link` table in the HIS schema upserted from MSG-10..13; HIS screens show the ticket instead of the manual `qms_no` | REQ-34 | Pilot | M |
| E2.7 Fallback: Debezium MySQL on the key tables (only if a capture point cannot be instrumented; needs row binlog, OQ-09) | REQ-33 | Pilot (conditional) | L |
| E2.8 Integration monitor API and metrics (API-A07..A09) | REQ-30 | Pilot | M |
| E2.9 HL7 v2 routes (Camel) for other systems; FHIR facade (MY Core) | — | Later | L |

## E3 · Visit and check-in

| Story | REQ | Tag | Size |
|---|---|---|---|
| E3.1 Visit, appointment and patient model; INV-1 enforcement (T-04) | REQ-01 | Skeleton | M |
| E3.2 Kiosk check-in by MRN or QR (API-D01, API-D02) | REQ-03 | Skeleton | M |
| E3.3 Ticket allocation (TicketSequence, FACILITY scope) | REQ-19 | Skeleton | S |
| E3.4 Patient tokens: issue, scope, expiry, revoke (T-08) | REQ-13 | Skeleton | S |
| E3.5 Counter check-in and walk-in (API-S11) | REQ-04 | Pilot; **built 11 Dec 2026** (API-S11, S12; staff-web screen SCR-12 open) | M |
| E3.6 Check-in window, early entry (API-S14), EC-14 | REQ-05 | Pilot; **built 11 Dec 2026** (API-S14) | S |
| E3.7 Self check-in lookup with controls (API-P01, API-P02) | REQ-05 | Pilot | M |
| E3.8 MyKad reader agent integration on the kiosk | REQ-03 | Pilot | L |
| E3.9 Send link SMS from kiosk and counter (API-D03, API-S15) | REQ-03, REQ-04 | Pilot | S |
| E3.10 Ticket series per issuing location: schema, HSI seed A/B/C, selection rules, REDIRECT, service-point series filter, slip and TV by series, admin tab ([ADR-0018](../adr/0018-ticket-series-per-issuing-location.md)). **Built 8 Dec 2026** (migration V3, API-A16..A19, settings screen in staff-web) | REQ-38, REQ-19 | Pilot | L |
| E3.11 Priority categories PENSIONER and BLOOD_DONOR, citizenship rule for ELDERLY, counter removal of an unproven category (EC-23). **Built 8–9 Dec 2026**, including the counter action (API-S21) | REQ-18 | Pilot | M |
| E3.12 HIS service calls HIS-01 (open encounter from appointment) and HIS-02 (record iPayment payment with receipt, payment mode IPAYMENT), client credentials and IP allow-list, idempotency; reuse PatientEncounterProcess.insertOP and insertBillPaymentWithReceipt ([13 §5](../spec/13-self-payment.md), [ADR-0019](../adr/0019-auto-encounter-and-ipayment-at-check-in.md)) | REQ-39, REQ-40 | Pilot; skeleton slice built 10 Dec 2026 (kiosk path, mocks; [13 §12](../spec/13-self-payment.md)) | L |
| E3.13 QMS payment module: eligibility (13 §4), PaymentIntent states, iPayment client, signed callback and re-query, RECORD_FAILED retry, daily reconciliation report | REQ-40, REQ-41 | Pilot; skeleton slice built 10 Dec 2026 (kiosk path, mocks; [13 §12](../spec/13-self-payment.md)) | L |
| E3.14 Patient PWA and kiosk screens: Daftar & bayar, amount, iPayment hand-off, DuitNow QR on the kiosk, receipt and number; poster-QR phone path (SCR-10, API-A21/P01/P15); counter monitor of unpaid and failed cases | REQ-05, REQ-39, REQ-41, REQ-42 | Pilot; skeleton slice built 10 Dec 2026 (kiosk path and phone path, mocks; [13 §12](../spec/13-self-payment.md)); counter monitor open | M |
| E3.15 iPayment onboarding with JANM (OQ-22), sandbox tests, UAT with the HSI finance unit | REQ-40 | Pilot; application approved by HOD IT on 11 Dec 2026, submitted through the HSI finance unit in week 1 | M |
| E3.16 Clinic counter arrival (HOD IT 10 Dec 2026, point 6): `arrived_at` on queue entries, API-S22 scan endpoint, `arrival_required` per station (API-A20), counter arrival screen SCR-21, presence column, e2e steps ([02 §10](../spec/02-queue-algorithm.md)). **Built 10 Dec 2026** (migration V5) | REQ-43 | Pilot | S |

## E4 · Journey engine

| Story | REQ | Tag | Size |
|---|---|---|---|
| E4.1 Rule model, DEPENDENCY and LAST, step advancement (T-05) | REQ-15, REQ-16 | Skeleton | M |
| E4.2 CONDITIONAL (billing) and LOAD_BALANCE | REQ-15, REQ-17 | Pilot | M |
| E4.3 Staff add station, transfer, dependency override (EC-03, EC-08) | REQ-21, REQ-22 | Pilot; **add station and transfer built 11 Dec 2026** (API-S13, API-S09); dependency override open | M |
| E4.4 Appointment cancel and reschedule handling in journeys | REQ-15 | Pilot | S |
| E4.5 End-of-day sweep (EC-10) | REQ-01 | Pilot; **built 11 Dec 2026** (`JourneyEngine.endOfDayTick`, every 10 min, latest closing time + 1 h) | S |

## E5 · Queue and staff commands

| Story | REQ | Tag | Size |
|---|---|---|---|
| E5.1 Weighted ordering, eligibility, Redis projection (T-07) | REQ-18 | Skeleton | M |
| E5.2 call-next, recall, skip, no-show, serve-start, serve-complete with audit (T-07) | REQ-20, REQ-21 | Skeleton | M |
| E5.3 Virtual queue hold and release with hysteresis | REQ-08 | Pilot; **built 11 Dec 2026** (API-P05, `rebalanceHold`, 60 s sweep); tracker presence button open (E7.7) | M |
| E5.4 Wait estimates (EWMA) | REQ-07 | Skeleton (simple), Pilot (tuned) | S |
| E5.5 Mark urgent, out-of-order call with reason (EC-19) | REQ-18 | Pilot; **mark urgent built 11 Dec 2026** (API-S10); out-of-order call open | S |
| E5.6 Station open, pause, close flows (EC-07) | REQ-28 | Pilot | M |

## E6 · Live updates and displays

| Story | REQ | Tag | Size |
|---|---|---|---|
| E6.1 Outbox and relay; SSE endpoints with replay and heartbeat (T-06) | REQ-07, REQ-25 | Skeleton | L |
| E6.2 TV display app with polling fallback (T-10) | REQ-25 | Skeleton | M |
| E6.3 Door display app (T-10) | REQ-26 | Skeleton | S |
| E6.4 Audio announcements: clip library, four languages, edge cache | REQ-25, REQ-14 | Pilot | L |
| E6.5 Edge node relay and outage behaviour (if production is off-site) | REQ-27 | Pilot (conditional) | L |
| E6.6 Device registry, keys, heartbeats (API-A06, API-D09) | REQ-27 | Pilot; **built 11 Dec 2026** (registry CRUD with one-time keys and rotation, heartbeat every 60 s from kiosk, TV and door apps, online flag; settings tab open) | M |

## E7 · Patient PWA

| Story | REQ | Tag | Size |
|---|---|---|---|
| E7.1 Tracker page on SSE, BM and EN (T-09) | REQ-07 | Skeleton | M |
| E7.2 Called and done screens (SCR-05, SCR-06) with feedback | REQ-09, REQ-10 | Skeleton (called), Pilot (done) | M |
| E7.3 Reminder landing with confirm and reschedule (SCR-03) | REQ-02 | Pilot | M |
| E7.4 My appointments (SCR-09) | REQ-06 | Pilot | M |
| E7.5 Self check-in UI with camera QR and masked match (SCR-10) | REQ-05 | Pilot | M |
| E7.6 Find my ticket and recover (SCR-07) | REQ-11 | Pilot | S |
| E7.7 Presence (I'm here / wait elsewhere), on-my-way | REQ-08, REQ-09 | Pilot | S |
| E7.8 PWA install prompt, Web Push subscription UI | REQ-36 | Pilot; **install banner, update bar and offline bar built 11 Dec 2026** for all five apps (shared PwaService in libs/ui; every app now has a service worker and manifest); Web Push UI open | M |
| E7.9 Mandarin and Tamil translations; accessibility audit | REQ-14, NFR-14 | Pilot | M |
| E7.10 Facility directory (SCR-08) | REQ-12 | Later | S |

## E8 · Kiosk

| Story | REQ | Tag | Size |
|---|---|---|---|
| E8.1 Kiosk app: welcome, language, MRN/QR entry, ticket screen (SCR-01, SCR-02) | REQ-03, REQ-14 | Skeleton | M |
| E8.2 Print ticket (ESC/POS) and offline counter mode (NFR-08, EC-20) | REQ-03, REQ-27 | Pilot | M |
| E8.3 Help button signal to the counter | REQ-03 | Pilot | S |

## E9 · Staff screens (HIS, built by the project team)

| Story | REQ | Tag | Size |
|---|---|---|---|
| E9.1 Temporary staff-web: clinic panel and pharmacy console (T-11) | REQ-21, REQ-23 | Skeleton; responsive shell (bottom tab bar, card rows) and keyboard shortcuts added 11 Dec 2026 | L |
| E9.2 `qms-client` Java 8 library; QMS module skeleton inside the HIS build with a sample view | REQ-35, NFR-17 | Skeleton (sample), Pilot | M |
| E9.3 Vaadin 7 call panel inside the HIS patient record (SCR-11) | REQ-21 | Pilot | L |
| E9.4 Vaadin 7 counter console (SCR-12) | REQ-22 | Pilot | L |
| E9.5 Vaadin 7 pharmacy console (SCR-13) | REQ-23 | Pilot | L |
| E9.6 Vaadin 7 dashboard, reports, monitor (SCR-16..18); rules and notifications moved to QMS `staff-web` ([ADR-0020](../adr/0020-admin-settings-in-qms-web.md)) | REQ-30..REQ-32 | Pilot | M |
| E9.7 HIS release packaging, feature flag, change-window process (OQ-15) | — | Pilot | S |
| E9.8 Freeze the staff-web operation views (clinic, counter, pharmacy); settings stay ([ADR-0020](../adr/0020-admin-settings-in-qms-web.md)) | — | Pilot end | S |
| E9.9 `staff-web` CAS sign-in (API-S19) replacing the dev login outside `dev`; ADMIN-only `/settings`; link from the HIS menu | REQ-28, REQ-29 | Pilot | S |

## E10 · Pharmacy

| Story | REQ | Tag | Size |
|---|---|---|---|
| E10.1 Pharmacy stages and eligibility; RDE auto-queue (T-12) | REQ-16, REQ-23 | Skeleton | M |
| E10.2 Counter assignment, TAT metrics, EC-12 merges | REQ-23 | Pilot | M |

## E11 · Notifications

| Story | REQ | Tag | Size |
|---|---|---|---|
| E11.1 Worker consuming events; logging provider (T-13) | REQ-36 | Skeleton | S |
| E11.2 Web Push (VAPID) provider and subscription storage | REQ-36 | **Built 11 Dec 2026** (API-P07, worker `PushProvider`, integration API I02/I03, delivery log); retries open | M |
| E11.3 SMS provider for the chosen gateway; fallback after `SMS_FALLBACK_SEC` | REQ-36 | Pilot | M |
| E11.4 Reminders 3-day and 1-day; schedules; quiet hours | REQ-02 | Pilot | M |
| E11.5 Templates per language with length check (API-A05) | REQ-29 | Pilot | S |
| E11.6 Cost and delivery metrics; report feed | REQ-32 | Pilot | S |

## E12 · Admin and configuration

| Story | REQ | Tag | Size |
|---|---|---|---|
| E12.1 Admin APIs: facilities, stations, service points, rules, categories, devices (API-A01..A06) | REQ-28 | Pilot | L |
| E12.2 Config export for disaster recovery | NFR-07 | Pilot | S |
| E12.3 Audit query API (API-A15) | REQ-24 | Pilot | S |
| E12.4 `staff-web` settings: stations and rules (SCR-19), notifications and priority (SCR-20); series tab built 8 Dec 2026 | REQ-28, REQ-29 | Pilot | M |

## E13 · KPI and reports

| Story | REQ | Tag | Size |
|---|---|---|---|
| E13.1 KPI summary from CallEvent (API-A10, T-14) | REQ-31 | Skeleton | M |
| E13.2 Station metrics, heatmap, alerts (API-A11, API-A12) | REQ-31 | Pilot | M |
| E13.3 KpiSnapshot materialisation and retention | REQ-31, NFR-20 | Pilot | M |
| E13.4 Six reports with PDF and Excel; scheduled email (API-A13, API-A14) | REQ-32 | Pilot | L |
| E13.5 *Withdrawn 6 Dec 2026:* iQMS baseline import and comparison report; replaced by period comparison inside E13.4 | — | — | — |

## E14 · Security and identity

| Story | REQ | Tag | Size |
|---|---|---|---|
| E14.1 Dev login, JWT, role and station guard, device key filter (T-08) | REQ-24 | Skeleton | M |
| E14.2 CAS 3.6 exchange (API-S19); acting-user audit from qms-client | REQ-24, REQ-35 | Pilot | M |
| E14.3 Rate limits, lookup attempt counters, geofence check | REQ-05, REQ-11 | Pilot | M |
| E14.4 Encryption at rest for `*_enc`, IC hashing with salt, log scrubbing filter and tests | REQ-37 | Skeleton (hash, scrub), Pilot | M |
| E14.5 Retention jobs: pseudonymise after 90 days; token sweep | REQ-37 | Pilot | M |
| E14.6 Security review, ASVS checklist, Trivy and Sonar gates | NFR-21 | Pilot | M |

## E15 · Transition and change

| Story | MG | Tag | Size |
|---|---|---|---|
| E15.1 Clinic and hardware inventory, device plan (MG-01, MG-03) | — | Pilot (discovery) | S |
| E15.2 Redirects for old QR codes if still in circulation (MG-04) | — | Pilot (optional) | S |
| E15.3 Training material, signage, super-user guide (MG-07) | — | Pilot | M |
| E15.4 Rollback rehearsal and RB-08 (MG-06) | — | Pilot | S |
| E15.5 Switch-off plan (MG-08) | — | Pilot end | S |

## E16 · Operations

| Story | NFR | Tag | Size |
|---|---|---|---|
| E16.1 Runbooks RB-01..RB-08 | NFR-22 | Pilot | M |
| E16.2 Synthetic checks from inside and outside the hospital | NFR-01 | Pilot | S |
| E16.3 Load test with the canonical scenario ×N; chaos tests for degraded modes | NFR-05, NFR-08..11 | Pilot | M |
| E16.4 Hypercare rota and daily KPI review template | NFR-22 | Pilot | S |

## Skeleton cut (for planning)

Stories tagged Skeleton: E1.1–E1.4, E2.1–E2.3, E3.1–E3.4, E4.1, E5.1, E5.2, E5.4, E6.1–E6.3, E7.1, E7.2 (called), E8.1, E9.1, E9.2 (sample), E10.1, E11.1, E11.2 (optional), E13.1, E14.1, E14.4 (hash, scrub). They map one to one onto the fourteen steps in [plan/01](01-walking-skeleton.md).
