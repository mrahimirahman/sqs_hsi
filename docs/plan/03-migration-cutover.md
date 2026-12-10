# Plan 03 · Go-live runbook (iQMS replacement)

**Purpose:** the operational sequence for switching each pilot clinic from iQMS to the QMS, with the go-live checklist, the rollback safety net and the switch-off. Requirements and criteria are in [spec/12-migration-iqms.md](../spec/12-migration-iqms.md). There is no iQMS data migration and no parallel run (scope change of 6 Dec 2026).

## 1. Timeline of transition tasks

| Week | Task | Owner | Output |
|---|---|---|---|
| 1–3 | Hardware and clinic inventory (MG-01): clinics on iQMS, volumes, TVs, printers, kiosks, posters with QR | HSI IT liaison + PM | Inventory sheet; OQ-13 answered |
| 3–6 | Hardware decision per device (MG-03): reuse, update, replace; order replacements | HSI IT | Device plan; purchase list |
| 10–14 | Training material for counter, clinic, pharmacy staff and super-users (MG-07); signage drafts in four languages | Change lead | Slides, quick cards, posters |
| 13–16 | Install displays and printers in the first pilot clinic alongside iQMS devices | HSI IT, frontend | Devices registered (API-A06), heartbeats green |
| 15–18 | Staff training sessions per clinic; UAT with the same staff | Change lead, QA | Attendance; UAT sign-off |
| 17 | Rollback rehearsal on the clinic floor after hours (MG-06) | All | Rehearsal report; RB-08 verified |
| 19 | Production environment ready (OQ-14); HIS release with QMS screens and outbox deployed at HSI (OQ-15) | Platform, HIS lead | Release record |
| 19 (Fri) | Go/no-go for clinic 1 | Steering | Decision record |
| 20 (Mon) | Go-live clinic 1; iQMS switched off for that clinic; posters replaced | All | Go-live checklist signed |
| 20 (Wed–Fri) | Go/no-go and go-live for the remaining pilot clinics and the pharmacy, one per day | Steering, all | Checklists |
| 21–24 | Hypercare on site; daily KPI review; rollback window open for each clinic (four weeks from its go-live) | Hypercare team | Daily log |
| 24+ | Switch-off decision (MG-08) once every clinic is four weeks stable | HOD IT | Sign-off |

## 2. Go-live checklist (per clinic)

**Go criteria** ([spec/12 §3](../spec/12-migration-iqms.md)) confirmed on the Friday before. On go-live morning:

1. Confirm the HIS release with the QMS module is live at HSI and the outbox is producing events for the clinic's codes (SCR-18).
2. Register the clinic's devices in the QMS; verify heartbeats and a test call on TV and door.
3. Switch iQMS off for this clinic (displays and ticket issue); keep it installed for the rollback window.
4. Replace posters and slips; redirect old QR codes if any are still in circulation (MG-04).
5. Super-user signs in to the HIS panel; dry call with a test ticket; test ticket cancelled.
6. Open the clinic on the QMS; floor assistants in place for the week.
7. Record the go-live time in the decision log; start the four-week rollback window.

## 3. Rollback procedure (RB-08)

Triggers are listed in [spec/12 §3](../spec/12-migration-iqms.md). Steps, target under 60 minutes:

1. Clinic sister announces the switch; floor assistant guides patients to the counter.
2. HSI IT re-enables iQMS for the clinic; iQMS displays switched on.
3. Counter issues iQMS tickets; patients already holding QMS tickets are served in order of their QMS `joined_at` (list from SCR-12).
4. QMS stays running read-only for the clinic (station PAUSED) so KPI data is preserved.
5. Incident ticket opened; post-incident review within three working days; re-go-live only after the review's actions are closed.

## 4. Communications

| Audience | Message | When | Channel |
|---|---|---|---|
| Clinic and pharmacy staff | What changes on go-live day; where the panel is; who to call | Week 17 training, reminder the day before | Briefing, quick card |
| Patients | One number for the day; wait anywhere; check the phone | From week 19 | Posters, kiosk screen, SMS reminder footer |
| HOD IT and director | Go/no-go outcomes, incidents, KPI snapshot | Weekly during 19–24 | Status page, steering |

## 5. Switching iQMS off (MG-08)

1. Confirm every pilot clinic has passed its four-week window without rollback.
2. HSI IT decides on archiving iQMS data and on licences; the QMS does not need any of it.
3. Stop the iQMS service for the pilot clinics; keep it for non-pilot clinics until Phase 3.
4. Close the transition epic.
