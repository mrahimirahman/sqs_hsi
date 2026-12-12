# 11 · Traceability

**Owns:** the join between requirements, spec sections, screens, endpoints, events and acceptance tests. Every id here is defined elsewhere ([docs/README.md](../README.md) lists the prefixes). The *FR* column is filled during reconciliation with the SRS ([source/README.md](../source/README.md)); *Delivery* repeats the tag from the register for filtering.

## 1. Functional requirements

| REQ | FR | Spec | Screens | Endpoints | Events / messages | Tests | Delivery |
|---|---|---|---|---|---|---|---|
| [REQ-01](00-overview.md) | | 01 §2.3, INV-1; 02 §8 | SCR-02, SCR-04 | API-P02, API-D02, API-S11 | EV-09 | T-04 | Skeleton |
| [REQ-02](00-overview.md) | | 07 §3; 01 §3.3 | SCR-03, SCR-09 | API-P08, API-P09, API-P10 | — | — | Pilot (1-day push reminder built 11 Dec 2026 as REQ-54) |
| [REQ-03](00-overview.md) | | 03 §5; 06 §2 | SCR-01, SCR-02 | API-D01, API-D02, API-D03 | — | T-04, T-09 | Skeleton (QR, MRN); Pilot (MyKad) |
| [REQ-04](00-overview.md) | | 03 §5, §6 | SCR-12 | API-S11, API-S15, API-S16 | — | WalkingSkeletonIT 10 | Pilot (API-S11 built 11 Dec 2026) |
| [REQ-05](00-overview.md) | | 03 §5; 08 §4; 02 §1; 13 §12 | SCR-10 | API-A21, API-P01, API-P15, API-P02, API-S14 | — | WalkingSkeletonIT 9, e2e | Pilot (poster-QR phone path built 10 Dec 2026; early entry by counter staff open) |
| [REQ-06](00-overview.md) | | 01 §3.3 | SCR-09 | API-P08 | — | — | Pilot |
| [REQ-07](00-overview.md) | | 02 §3, §7 | SCR-04 | API-P03, API-P04 | EV-09 | T-09 | Skeleton |
| [REQ-08](00-overview.md) | | 02 §4, §5; 07 §3 | SCR-04 | API-P05 | EV-09 | T-07, WalkingSkeletonIT 10 | Skeleton (position); hold and API-P05 built 11 Dec 2026; Pilot (notification) |
| [REQ-09](00-overview.md) | | 02 §6; 07 §3 | SCR-05, SCR-14, SCR-15 | API-P06 | EV-03, EV-08, EV-10 | T-10, WalkingSkeletonIT 10 | Skeleton (displays); API-P06 built 11 Dec 2026; Pilot (push) |
| [REQ-10](00-overview.md) | | 01 §5 | SCR-06 | API-P11 | EV-11 | WalkingSkeletonIT 10 | Pilot (API-P11 built 11 Dec 2026; done-screen wiring open) |
| [REQ-11](00-overview.md) | | 08 §4 | SCR-07 | API-P12, API-P13 | — | — | Pilot |
| [REQ-12](00-overview.md) | | 06 §2 | SCR-08 | API-P14 | — | — | Later |
| [REQ-13](00-overview.md) | | 08 §3; 01 INV-7 | SCR-06 | all `/public/**` | — | T-08 | Skeleton |
| [REQ-14](00-overview.md) | | 07 §5; 09 NFR-15 | SCR-01, SCR-14 | `Accept-Language` | EV-08 | — | Skeleton (screens), Pilot (audio); BM and EN only, Mandarin and Tamil removed 11 Dec 2026 |
| [REQ-15](00-overview.md) | | 03 §3 | SCR-19 | API-A03 | — | T-05 | Skeleton (DEPENDENCY, LAST) |
| [REQ-16](00-overview.md) | | 03 §3.2; 01 INV-4; 05 §2 | SCR-13 | API-S17 | MSG-06 | T-12 | Skeleton |
| [REQ-17](00-overview.md) | | 03 §3.3; 05 §2 | — | — | MSG-07, MSG-08 | — | Pilot (OQ-06) |
| [REQ-18](00-overview.md) | | 02 §3, §8.5; 01 INV-6 | SCR-20, SCR-12 | API-A04, API-S10 | — | T-07, WalkingSkeletonIT 10 | Skeleton; API-S10 built 11 Dec 2026 |
| [REQ-19](00-overview.md) | | 02 §8; 01 INV-3 | SCR-02 | — | — | T-04 | Skeleton |
| [REQ-20](00-overview.md) | | 02 §6; 01 §3.2 | SCR-11, SCR-05 | API-S04, API-S05, API-S06 | EV-07 | T-07 | Skeleton |
| [REQ-21](00-overview.md) | | 06 §3; 04 §5.2 | SCR-11 | API-S01 to API-S09 | EV-01 to EV-07 | T-11 | Skeleton (staff-web); Pilot (Vaadin 7) |
| [REQ-22](00-overview.md) | | 06 §3 | SCR-12 | API-S11 to API-S16 | — | WalkingSkeletonIT 10 | Pilot (S09–S14 built 11 Dec 2026; S15, S16 open) |
| [REQ-23](00-overview.md) | | 02 §2; 06 §3 | SCR-13 | API-S17, API-S03 | — | T-11, T-12 | Skeleton (stages, call); Pilot (full) |
| [REQ-24](00-overview.md) | | 08 §2, §6 | — | API-S19, API-A15 | — | T-08, WalkingSkeletonIT 10 | Pilot (dev login in skeleton; API-A15 built 11 Dec 2026) |
| [REQ-25](00-overview.md) | | 06 §4; 07 §2 | SCR-14 | API-D04, API-D05, API-D08 | EV-03, EV-08 | T-10 | Skeleton (visual); Pilot (audio; BM and EN built 11 Dec 2026 as REQ-55) |
| [REQ-26](00-overview.md) | | 06 §4 | SCR-15 | API-D06, API-D07 | EV-03 to EV-06 | T-10 | Skeleton |
| [REQ-27](00-overview.md) | | 09 §3, NFR-08, NFR-09 | SCR-01, SCR-14 | API-D05, API-D09 | — | — | Pilot |
| [REQ-28](00-overview.md) | | 03; 01 §2.1 | SCR-19 | API-A02, API-A03 | — | T-02 | Pilot (seeded in skeleton) |
| [REQ-29](00-overview.md) | | 07 §5 | SCR-20 | API-A05, API-A04 | — | — | Pilot |
| [REQ-30](00-overview.md) | | 05 §10 | SCR-18 | API-A07, API-A08, API-A09 | — | T-14 | Pilot (API-A09 in skeleton) |
| [REQ-31](00-overview.md) | | 01 §5; 09 | SCR-16 | API-A10, API-A11, API-A12 | — | T-14 | Skeleton (summary); Pilot |
| [REQ-32](00-overview.md) | | 06 §5 | SCR-17 | API-A13, API-A14 | — | — | Pilot |
| [REQ-33](00-overview.md) | | 05 §2, §6 | SCR-18 | — | MSG-01 to MSG-08 | T-03 | Skeleton (mock); Pilot |
| [REQ-34](00-overview.md) | | 05 §3; 01 INV-8 | SCR-18 | — | MSG-10 to MSG-13 | T-12 | Skeleton (mock); Pilot |
| [REQ-35](00-overview.md) | | 08 §2 | SCR-11 | `/staff/**` | — | — | Pilot |
| [REQ-36](00-overview.md) | | 07 §2, §4, §6 | SCR-03, SCR-04 | API-P07, API-I02, API-I03 | — | T-13, WalkingSkeletonIT 11, PushMessagesTest | Pilot (Web Push built 11 Dec 2026; SMS fallback deferred) |
| [REQ-37](00-overview.md) | | 08 §5; 01 INV-9 | SCR-10, SCR-14, SCR-15 | API-P12 | EV-03 | T-10 | Skeleton |
| [REQ-38](00-overview.md) | | 02 §8; 01 §2 | SCR-01, SCR-02, SCR-12, SCR-14, SCR-19 | API-D01, API-D02, API-S11, API-A02..A04, API-A16..A19 | — | — | Pilot |
| [REQ-39](00-overview.md) | | 13 §1–§5 | SCR-01, SCR-02, SCR-03 | API-D10, API-A16, HIS-01 (mock) | MSG-02 | WalkingSkeletonIT 8, e2e | Pilot (kiosk path built 10 Dec 2026) |
| [REQ-40](00-overview.md) | | 13 §5–§9 | SCR-02, SCR-03 | API-X01, API-D11, HIS-02 (mock) | MSG-07, MSG-08 | WalkingSkeletonIT 8, e2e | Pilot (kiosk path built 10 Dec 2026) |
| [REQ-41](00-overview.md) | | 13 §6; 02 §8 | SCR-02, SCR-03, SCR-10 | API-D10, API-D11, API-P13, API-P15 | — | WalkingSkeletonIT 8–9, e2e | Pilot (built 10 Dec 2026) |
| [REQ-42](00-overview.md) | | 13 §4; 10 EC-26..31 | SCR-11 | API-D12 | — | WalkingSkeletonIT 8, e2e | Pilot (built 10 Dec 2026) |
| [REQ-43](00-overview.md) | | 02 §10; 01 §2 | SCR-11, SCR-21 | API-S22, API-A20 | EV-14 | WalkingSkeletonIT 7, ArrivalCodeTest, e2e | Pilot (built 10 Dec 2026) |
| [REQ-44](00-overview.md) | | 01 §2.1; 02 §6, §7; 10 EC-35 | SCR-11, SCR-15 | API-S23, API-S24, API-S03, API-D07 | EV-15, EV-16 | WalkingSkeletonIT 12, e2e | Pilot (built 11 Dec 2026) |
| [REQ-45](00-overview.md) | | 02 §6 | SCR-11 | API-S25 | — | WalkingSkeletonIT 12, e2e | Pilot (built 11 Dec 2026) |
| [REQ-46](00-overview.md) | | 06 §9 | SCR-11 | API-S01 | EV-14 | e2e | Pilot (built 11 Dec 2026) |
| [REQ-47](00-overview.md) | | 06 §9 | SCR-21 | API-S01 | EV-14 | e2e | Pilot (built 11 Dec 2026) |
| [REQ-48](00-overview.md) | | 06 §9 | SCR-01, SCR-02 | API-D01 | — | e2e | Pilot (built 11 Dec 2026) |
| [REQ-49](00-overview.md) | | 02 §8.4; 06 §9 | SCR-14 | API-D04, API-D05 | EV-03, EV-04 | e2e | Pilot (built 11 Dec 2026) |
| [REQ-50](00-overview.md) | | 02 §6.1; 01 §2.1, §3.2; 10 EC-36 | SCR-11, SCR-19 | API-A20, API-S01, API-S04 | EV-02, EV-07 | QueueRulesTest, QueueRulesIT | Pilot (built 11 Dec 2026) |
| [REQ-51](00-overview.md) | | 02 §6.2, §10; 01 §2.3, INV-6; 10 EC-18, EC-38 | SCR-04, SCR-11, SCR-19 | API-A20, API-S01, API-S22, API-P03 | EV-09 | QueueRulesTest, QueueRulesIT | Pilot (built 11 Dec 2026) |
| [REQ-52](00-overview.md) | | 02 §11; 01 §2.4; 09 §4; 10 EC-37 | SCR-11, SCR-19 | API-A22, API-S26 | EV-17, EV-18 | CapacityAlertIT, capacity-alert-banner and capacity-alerts-tab specs | Pilot (built 11 Dec 2026) |
| [REQ-53](00-overview.md) | | 04 §5.4; 06 §5, §10 | SCR-17 | API-A13 | — | SatisfactionReportIT, satisfaction.page spec | Pilot (built 11 Dec 2026) |
| [REQ-54](00-overview.md) | | 07 §5, §8; 01 §2.1, §2.3; 08 §3, §5, §7; 10 EC-39..EC-41, OQ-28 | SCR-04, SCR-06 | API-P17, API-A23, API-I03, API-I04 | `qms.notify.appointment_reminder` | ReminderIT, PushMessagesTest, reminder-opt-in.component spec, e2e walking-skeleton | Pilot (built 11 Dec 2026; push only) |
| [REQ-55](00-overview.md) | | 07 §9; 09 §7; 10 EC-42, EC-43, OQ-29 | SCR-14 | API-D04 | EV-03, EV-04, EV-08 | announcer, announcement-queue, announce-player, phrase and store-recall specs (tv-display) | Pilot (built 11 Dec 2026; placeholder clips) |
| [REQ-56](00-overview.md) | | 08 §1, §4, §5, §7; 01 §2.1, §2.3; 06 §12; 10 EC-44..EC-46, OQ-30 | SCR-10, SCR-04, SCR-19 | API-P18, API-A24, API-P15 | — | LocationCheckInIT, GeofenceTest, location-checkin.component spec, geofence-section.component spec, e2e walking-skeleton | Pilot (built 11 Dec 2026; switched off until HSI confirms the centre) |
| [REQ-57](00-overview.md) | | 08 §1, §2, §3, §5, §7; 01 §2.3; 07 §7; 06 §12; 10 EC-47..EC-49 | SCR-04, SCR-05, SCR-06 | API-P19, API-P03, API-P04, API-P07, API-S22 | EV-09, EV-10, EV-11 | CompanionIT, companion-share.component spec, tracker.companion spec, e2e walking-skeleton | Pilot (built 11 Dec 2026) |
| [REQ-58](00-overview.md) | | 02 §7, §7.1; 01 §2.3, §2.4, §5; 04 §3, §5.2, §5.4, §6; 06 §5, §13; 09 §4, §8; adr/0021 | SCR-04, SCR-11, SCR-17 | API-P03, API-S01, API-A25, API-A26 | EV-09 | WaitPredictionTest, WaitPredictionIT, wait-profile.page spec, call-panel.page spec (chip) | Pilot (built 11 Dec 2026: tracker range, call panel chip, wait-profile page; kiosk and TV range and the reason line open) |
| [REQ-59](00-overview.md) | | 07 §4; 06 §12; adr/0021 | SCR-12 | API-S12 (score field), reminder scheduler (to be specified) | — | — (proposed) | Proposed · AI roadmap 11 Dec 2026 |
| [REQ-60](00-overview.md) | | 09 §4, §7; adr/0021 | SCR-16, SCR-18 | API-A06 devices, Prometheus alert rules (to be specified) | — | — (proposed) | Proposed · AI roadmap 11 Dec 2026 |
| [REQ-61](00-overview.md) | | 03 §1, §3.1, §4; 02 §1, §12; 01 §2.2, §5, INV-6; 04 §2, §3, §5.2, §6; 05 §3.2, §5, §9, §10; 06 §3, §13; 09 §8; 10 EC-50..EC-54, OQ-31 | SCR-23, SCR-04, SCR-14 | API-S27, API-S28, API-P03, API-S03 to API-S06 | EV-19, EV-09; MSG-04, MSG-09 | LabQueueIT, LabRulesTest, lab.page spec, lab-status spec | Pilot (built 11 Dec 2026 against the mock HIS, Phase 2 slice; gaps EC-50..EC-53, OQ-31) |
| [REQ-62](00-overview.md) | | 02 §13; 01 §2; 04 API-P20; 06 §14; 10 EC-55..EC-58, OQ-32; adr/0022 | SCR-02, SCR-04, SCR-10, SCR-11 | API-D02, API-D10, API-P15, API-P20, API-P03, API-S01, API-S03, API-S25 | — | FamilyGroupIT (2 tests); KioskFlow spec "registers the next family member"; family-switcher.component spec; e2e family-first-child, family-second-child, family-tracker-switcher, family-room-follow | Pilot (built 11 Dec 2026) |

## 2. Non-functional and migration requirements

| Group | Ids | Defined in | Verified by |
|---|---|---|---|
| Non-functional | NFR-01 to NFR-22 | [09 §1](09-nfr-operations.md) | Column *Verified by* in that table; load and chaos tests in the pilot test plan |
| Migration | MG-01 to MG-08 | [12 §2](12-migration-iqms.md) | Column *Acceptance* in that table; runbook [plan/03](../plan/03-migration-cutover.md) |

## 3. Screens to requirements (reverse index)

| Screen | Requirements |
|---|---|
| [SCR-01](06-screens.md), [SCR-02](06-screens.md) | REQ-01, REQ-03, REQ-07, REQ-14, REQ-19, REQ-27, REQ-48 |
| [SCR-03](06-screens.md) | REQ-02, REQ-36 |
| [SCR-04](06-screens.md) | REQ-07, REQ-08, REQ-36, REQ-51, REQ-54, REQ-56, REQ-57, REQ-58, REQ-61 |
| [SCR-05](06-screens.md) | REQ-09, REQ-20, REQ-57 |
| [SCR-06](06-screens.md) | REQ-10, REQ-13, REQ-54, REQ-57 |
| [SCR-07](06-screens.md) | REQ-11 |
| [SCR-08](06-screens.md) | REQ-12 |
| [SCR-09](06-screens.md) | REQ-02, REQ-06 |
| [SCR-10](06-screens.md) | REQ-05, REQ-37, REQ-56 |
| [SCR-11](06-screens.md) | REQ-20, REQ-21, REQ-35, REQ-43, REQ-44, REQ-45, REQ-46, REQ-50, REQ-51, REQ-52, REQ-58 |
| [SCR-12](06-screens.md) | REQ-04, REQ-18, REQ-22 |
| [SCR-13](06-screens.md) | REQ-16, REQ-23 |
| [SCR-14](06-screens.md) | REQ-09, REQ-14, REQ-25, REQ-27, REQ-37, REQ-49, REQ-55 |
| [SCR-15](06-screens.md) | REQ-09, REQ-26, REQ-37, REQ-44 |
| [SCR-16](06-screens.md) | REQ-31 |
| [SCR-17](06-screens.md) | REQ-32, REQ-53, REQ-58 |
| [SCR-18](06-screens.md) | REQ-30, REQ-33, REQ-34 |
| [SCR-19](06-screens.md) | REQ-15, REQ-28, REQ-50, REQ-51, REQ-52, REQ-56 |
| [SCR-20](06-screens.md) | REQ-18, REQ-29 |
| [SCR-21](06-screens.md) | REQ-43, REQ-47 |
| [SCR-23](06-screens.md) | REQ-61 |

## 4. Decisions to requirements

| ADR | Supports |
|---|---|
| ADR-0001 | REQ-33, REQ-36, NFR-19 |
| ADR-0002 | REQ-35, NFR-17 |
| ADR-0003 | REQ-21, REQ-22, REQ-23, REQ-35 |
| ADR-0004 | REQ-33, REQ-34 |
| ADR-0005 | REQ-07, REQ-25, REQ-34, REQ-36, NFR-07 |
| ADR-0006 | REQ-07, REQ-18, NFR-02 |
| ADR-0007 | REQ-07, REQ-25, REQ-26, NFR-03 |
| ADR-0008 | REQ-11, REQ-13, REQ-57 |
| ADR-0009 | REQ-24, REQ-35 |
| ADR-0010 | REQ-01, REQ-34 |
| ADR-0011 | REQ-18 |
| ADR-0012 | REQ-01, REQ-19 |
| ADR-0013 | REQ-03, REQ-07, REQ-25, REQ-26 |
| ADR-0014 | REQ-37, REQ-56 |
| ADR-0015 | NFR-01, NFR-07 |
| ADR-0016 | documentation process |
| ADR-0017 | REQ-17, REQ-33, REQ-34 (in-house HIS, proposed) |
| ADR-0018 | REQ-18, REQ-19, REQ-38 |
| ADR-0019 | REQ-34, REQ-39, REQ-40, REQ-41, REQ-42 (proposed) |
| ADR-0020 | REQ-28, REQ-29 |

## 5. Reconciliation status

| Step | Done |
|---|---|
| SRS exported to `docs/source/` | ☐ |
| REQ → FR mapping filled in §1 | ☐ |
| NFR numbering aligned | ☐ |
| MG wording checked against SRS §6 | ☐ |
| Integration message list compared | ☐ |
| Reconciliation ADR written | ☐ |

---
*Requirements covered: cross-reference only; no definitions.*
