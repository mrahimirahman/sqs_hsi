# Plan 02 · 24-week pilot roadmap

**Purpose:** phases, milestones, workstreams, dependencies, effort allocation and risks for the pilot at Hospital Sultan Ismail. Week 1 starts after HOD IT approval; the target is two weeks after approval. Figures are estimates to be confirmed after discovery and against the man-day sheet once exported ([source/README.md](../source/README.md)).

> **6 Dec 2026:** the project team is the HIS vendor with the source in hand, there is no iQMS data migration, and production hosting is decided later. Discovery no longer contains vendor negotiation and could be shortened; the 24-week frame is kept until the estimate is reworked.

## 1. Phases

| Phase | Weeks | Goal | Exit criterion |
|---|---|---|---|
| Pre-project | Dec 2026 | Design, prototypes, proposal, specification (this repository), HIS code survey | HOD IT approval of scope and the three decisions |
| A · Discovery & integration spec | 1–6 | Pilot station list and HIS codes, KPI targets, hardware inventory (MG-01, MG-03), internal HIS interface specification from the code survey, dev and UAT environments on project infrastructure | Integration spec signed off; backlog groomed; environments available |
| B · Build | 7–16 | Walking skeleton (weeks 7–10), then pilot features; Vaadin 7 screens and outbox in the HIS; patient apps; notifications | Feature-complete against *Pilot* tags; internal test pass |
| C · Integration & UAT | 15–18 | HIS build with outbox and screens in the HIS test instance; UAT with clinic and pharmacy staff; load and chaos tests; production hosting chosen (OQ-14) | UAT signed; NFR targets met in UAT |
| D · Deployment & go-live | 19–20 | Production environment, HIS release at HSI, final training, go-live clinic by clinic (MG-06) | All pilot clinics on QMS; rollback rehearsed |
| E · Pilot live & hypercare | 21–24 | On-site support, daily KPI review, defect fixes, tuning of weights and thresholds | Stable four weeks; KPI report; go decision for Phase 2 (lab) |

Later phases: Phase 2 Lab (≈10 weeks), Phase 3 whole hospital (≈16 weeks), k3s migration ([ADR-0015](../adr/0015-compose-first-k3s-later.md)). A first slice of the lab queue (REQ-61, [plan/05](05-backlog.md) E18) was built on 11 Dec 2026 against the mock HIS, ahead of Phase 2; the phase keeps the HIS capture points (OQ-31), lab TAT and the gaps EC-50..EC-53.

## 2. Milestones

| # | Milestone | Week | Evidence |
|---|---|---|---|
| M1 | Solution design and 20 prototype screens | done, 4–6 Dec 2026 | Artifacts |
| M2 | Proposal to HOD IT | done, 5 Dec 2026 | Deck |
| M3 | Developer spec and plan (English) | Dec 2026 | This repository |
| M4 | HOD IT approval; week 1 date fixed | gate | Decision record |
| M5 | Integration spec signed off; discovery report | 6 | Interface spec, MG-01 inventory |
| M6 | Walking skeleton demo | 10 | [plan/01](01-walking-skeleton.md) demo script |
| M7 | Integration and UAT passed | 18 | UAT sign-off |
| M8 | First clinic go-live | 20 | Go-live checklist |
| M9 | Pilot stable | 24 | KPI report, hypercare close |

## 3. Workstreams by phase

| Workstream | A · Discovery (1–6) | B · Build (7–16) | C · Integration & UAT (15–18) | D · Go-live (19–20) | E · Hypercare (21–24) |
|---|---|---|---|---|---|
| Backend (qms-core, workers) | Confirm rules and constants with clinic ops; finalise OpenAPI | Skeleton T-01..T-14; then counter flows, transfer, mark-urgent, admin APIs, reports, KPI, notifications | Performance and chaos tests; fixes | Production configuration | Tuning weights, thresholds; defects |
| Patient apps (Angular) | Device inventory (OQ-13); language review | Kiosk, tracker, TV, door; then reminder, done, find-my-ticket, my appointments, self check-in; BM and EN only | Device lab tests; accessibility audit | Posters and QR (MG-04 if needed) | Field feedback fixes |
| HIS build (Vaadin 7, outbox) | Code survey; interface spec; `qms-client` design; HIS test instance | Outbox writes at capture points; call panel, counter console, pharmacy console, dashboard, 4 admin screens | HIS build in the test instance; staff UAT | HIS release at HSI (OQ-15) | Super-user support; hotfixes |
| Integration (his-adapter) | Interface spec; outbox tailing design; fallback decision (OQ-09) | Outbox relay; outbound reference table; monitor | End-to-end with the HIS test instance; DLQ drills | Production switch | Monitoring |
| Platform and security | Dev and UAT on project infrastructure; CAS attributes; secrets store | CI gates; backups | Security review; load test; restore drill; hosting decision (OQ-14) | Production environment build; readiness review | On-call rota |
| Transition (MG) | MG-01 inventory; MG-03 hardware | Training material; signage | Staff training (MG-07); rollback rehearsal | Go-lives (MG-06) | MG-08 preparation |
| Management and QA | Governance set-up; risk log; test strategy | Weekly demo; backlog grooming | UAT management; defect triage | Go/no-go per clinic | KPI reporting; lessons learned |

## 4. Effort allocation (placeholder until the sheet is reconciled)

Proposal estimate **396 man-days**, to be reworked: vendor-dependent items drop out, HIS build work moves in-house (already counted in the deck as "skrin staf Vaadin 7 dalam HIS"), and the iQMS migration activities are removed. Proposed split by phase until then:

| Phase | Man-days | Share |
|---|---|---|
| A · Discovery & integration spec | 30 | 8 % |
| B · Build | 230 | 61 % |
| C · Integration & UAT | 60 | 16 % |
| D · Deployment & go-live | 20 | 5 % |
| E · Hypercare | 40 | 10 % |

Suggested team: 1 solution lead / PM (part time), 2 backend developers, 1 frontend developer, 1 HIS developer (Vaadin 7, outbox), 1 QA, 1 change and training lead from HSI.

## 5. Dependencies on the hospital

| Dependency | Needed by | Owner | If late |
|---|---|---|---|
| HOD IT approval and the three decisions (scope, liaison officer, HIS change approval) | Week 0 | HOD IT | Everything shifts |
| Liaison officer from HSI IT | Week 1 | HOD IT | Discovery interviews slip |
| Pilot station list, HIS codes, KPI targets (OQ-11, OQ-12) | Week 4 | HSI IT, Quality Unit | Seed data stays canonical sample |
| HIS test instance at HSI (or a copy on project infrastructure with anonymised data) | Week 12 | HSI IT, project team | UAT slips |
| Change window for HIS releases at HSI (OQ-15) | Week 6 | HOD IT | Go-live slips |
| SMS gateway contract (OQ-04) | Week 10 | HSI IT | Pilot starts push-only with counter SMS |
| Production hosting decision (OQ-14) | Week 14 | HOD IT | UAT on project infrastructure; go-live slips |
| iQMS hardware inventory (OQ-13) | Week 3 | HSI IT | Replacement devices ordered late |
| CAS attributes and service accounts | Week 8 | HSI IT | Dev login used in UAT only |

## 6. Risks

| Risk | Likelihood / impact | Mitigation | Owner |
|---|---|---|---|
| HIS releases at HSI delayed by change windows or regression concerns | Medium / high | Outbox and screens built as an isolated HIS module; UAT in the HIS test instance; feature flags; hotfix path | HIS lead |
| Hospital network outages between clinics and the QMS servers | Medium / high | Edge node, polling fallbacks, kiosk counter mode | Platform |
| Production hosting undecided late | Medium / medium | Design deployable on MyGovCloud or HSI servers; decision gate at week 14 | HOD IT, PM |
| iPhone users do not install the PWA | High / medium | SMS fallback after `SMS_FALLBACK_SEC`; posters explaining Add to Home Screen | Product |
| Doctors ignore the call panel | Medium / high | One click in the existing screen; implicit serve-start; super-users; dashboard shows usage | Clinic lead |
| MyKad reader SDK or driver issues on kiosks | Medium / medium | QR and MRN entry first; MyKad added in build phase | Frontend |
| HIS code capture points incomplete (missed event) | Medium / medium | Code survey; contract tests on the outbox; fallback polling on views | Integration lead |
| SMS cost exceeds budget | Medium / low | Cost report weekly; push adoption campaign | PM |
| Spec and SRS diverge | Medium / medium | Export SRS and reconcile in week 1 ([source/README.md](../source/README.md)) | Solution lead |

## 7. Governance

- Weekly 30-minute progress review with HSI IT (status page: *Kemajuan QMS HSI*).
- Fortnightly steering with HOD IT: risks, decisions, HIS release scheduling.
- Go/no-go review before each clinic go-live (criteria in [spec/12 §3](../spec/12-migration-iqms.md)).
- Change control: any change to scope or the three decisions is logged as an ADR or a backlog change with HOD IT sign-off.
