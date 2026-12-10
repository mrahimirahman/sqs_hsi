# 06 · Screens

**Owns:** the catalogue of the 20 prototype screens as `SCR-nn`: purpose, audience, data shown, actions and the endpoints and events they use. Behaviour is *referenced*, not redefined: states in [01](01-domain-model.md), ordering in [02](02-queue-algorithm.md), endpoints and events in [04](04-api.md), notifications in [07](07-notifications.md).

Source: the prototype canvases (English and Bahasa Melayu, 20 artboards each, 6 Dec 2026). Patient and display screens are **product designs** for the Angular apps. Staff and admin screens are **flow and content only**: they are rebuilt inside the HIS in Vaadin 7 following the HIS theme (REQ-21, [ADR-0003](../adr/0003-staff-ui-vaadin7-inside-his.md)), except the admin configuration screens SCR-19 and SCR-20, which stay in the QMS `staff-web` app ([ADR-0020](../adr/0020-admin-settings-in-qms-web.md)).

## 1. Apps and audiences

| App | Technology | Screens | Audience | Auth |
|---|---|---|---|---|
| Kiosk | Angular, 768×1024 touch, `frontend/apps/kiosk` | SCR-01, SCR-02 | Patients at the entrance | Device key |
| Patient PWA | Angular + `@angular/pwa`, phone first, `frontend/apps/patient` | SCR-03 to SCR-10 | Patients on their own phone | Patient token |
| Displays | Angular, `frontend/apps/tv-display`, `door-display` | SCR-14, SCR-15 | Waiting areas, consultation rooms | Device key |
| Staff (HIS) | Vaadin 7 inside HIS via `qms-client`; temporary `frontend/apps/staff-web` in the skeleton | SCR-11 to SCR-13, SCR-21 | Counter, clinic, pharmacy staff | CAS → JWT |
| Management (HIS) | Vaadin 7 inside HIS | SCR-16 to SCR-18 | IT unit, management | CAS → JWT, roles ADMIN / MANAGEMENT |
| Admin settings (QMS) | Angular, `frontend/apps/staff-web` route `/settings` (permanent, [ADR-0020](../adr/0020-admin-settings-in-qms-web.md)) | SCR-19, SCR-20 | IT unit | CAS → JWT, role ADMIN |

## 2. Patient screens

| Id | Screen (canvas file) | Purpose | Data shown (source) | Actions → API | Live events | REQ | Delivery |
|---|---|---|---|---|---|---|---|
| SCR-01 | Kiosk: scan MyKad / QR (`KioskWelcome`) | Entry point; language choice; two check-in methods; walk-in redirect; help | Facility name, time, 4 language buttons, "Step 1 of 2", counters for walk-ins (config) | Insert MyKad / Scan QR → API-D01; Need help → signals counter (API-D09 note) | — | REQ-03, REQ-14 | Skeleton (QR/MRN), Pilot (MyKad) |
| SCR-02 | Kiosk: Visit ID and journey (`Main`) | Confirm identity, show the ticket and the day's journey | Ticket (large), "one number for N appointments", tracker QR, journey steps with location and hint (Go now / Next / Last), virtual-queue note | Send link to phone → API-D03; Print ticket → API-D02 `print:true` | — | REQ-01, REQ-03, REQ-07 | Skeleton |
| SCR-22 | Kiosk: payment (`Payment`) | Collect the registration fee before the number when the location has self-payment on ([13](13-self-payment.md)) | Amount from the HIS, iPayment DuitNow QR, "waiting for confirmation" with minutes left, Cancel → counter; ended states (failed, cancelled, expired); the ticket slip then shows the receipt number or "exempt" | Check in & pay → API-D10; poll → API-D11; Cancel → API-D12 | — | REQ-39, REQ-40, REQ-41 | **Built 10 Dec 2026** (mock gateway) |
| SCR-03 | PWA: 3-day reminder (`Reminder`) | Reminder landing from push or SMS; confirm or reschedule | Date, arrival slot, appointments list with prep notes, bring-list, notification nudge | I will attend → API-P09; Request a new date → API-P10; Turn on notifications → API-P07 | — | REQ-02, REQ-36 | Pilot |
| SCR-04 | PWA: queue tracker (`Tracker`) | Live position during the visit | Ticket, current station, people ahead, estimate, now calling, journey checklist with times, virtual-queue note | Turn on notifications → API-P07; I'm here / Wait elsewhere → API-P05 | API-P04: EV-09, EV-10, EV-11 | REQ-07, REQ-08 | Skeleton |
| SCR-05 | PWA: your turn is called (`Called`) | Full-screen call notice | Ticket, room or counter, station, hold-after-3-calls note | I'm on my way → API-P06; Directions (link) | EV-10 | REQ-09, REQ-20 | Skeleton (via EV), Pilot (push) |
| SCR-06 | PWA: visit complete (`Done`) | Summary and feedback | Per-station times, total time, next appointment and reminder note, rating 1–5, link expiry notice | Rate → API-P11 | EV-11 | REQ-10, REQ-13 | Pilot |
| SCR-07 | PWA: find my ticket (`LostTicket`) | Recover position without login | Facility, service, number inputs; result card with status and people ahead | Find ticket → API-P12; Open tracker → API-P13 (adds IC last 4 / MRN step) | — | REQ-11 | Pilot |
| SCR-08 | PWA: facility directory (`Facilities`) | Multi-site entry point | Search, type filter, facility cards with services and hours | Today's ticket → SCR-07; Call, Location (links) → API-P14 | — | REQ-12 | Later |
| SCR-09 | PWA: my appointments (`MyAppointments`) | Upcoming HIS appointments, no login | Dated cards: items, Confirmed / Not confirmed / 3-day reminder chip, check-in opening time | Confirm attendance → SCR-03; Scan clinic QR → SCR-10 | — | REQ-06 | Pilot |
| SCR-10 | PWA: self check-in by poster QR (`SelfCheckinPage`, route `/daftar?lokasi=…&kod=…`) | Poster QR → MRN or IC → today's appointment → check in, paying on the phone where the location collects the fee ([13](13-self-payment.md)); no kiosk, no account | Location name, MRN / IC toggle, masked name, today's appointments (time, clinic), series and counters, fee note, declarable categories, window note; already checked in → "See my queue"; errors: no appointment, wrong poster, too many attempts, counter required | Find → API-P01; Check in (& pay) → API-P15 → the phone opens `pay_url`, API-P13 `/return` lands on SCR-03; See my queue → SCR-03 | — | REQ-05, REQ-37, REQ-41 | ★ built 10 Dec 2026 (the phone's camera app opens the poster URL; no in-app camera) |

## 3. Staff screens (inside the HIS)

| Id | Screen (canvas file) | Purpose | Data shown (source) | Actions → API | Live events | REQ | Delivery |
|---|---|---|---|---|---|---|---|
| SCR-11 | Call panel inside HIS (`StaffCall`) | Call the next patient from the patient-record screen | Panel: station and room, now serving ticket + status, counts (waiting, called, done, no-show, priority); grid: Visit ID, status/category label, patient (name, age, sex, MRN, masked IC), appointment time, waiting, journey with ticks | Call next → API-S03; Recall → API-S04; Skip → API-S05; Transfer → API-S09; Done → API-S08 (implicit serve-start per station config); row Call (urgent/out of order, role) → API-S03 with `entry_id` | API-S02: EV-01..EV-07, EV-12 | REQ-21, REQ-20 | Skeleton (staff-web), Pilot (Vaadin) |
| SCR-12 | Registration counter console (`Counter`) | Manual check-in, walk-ins, oversight of patients in hospital | Form: MyKad/MRN, priority, first station; patient banner with today's HIS appointments; last ticket; grid: Visit ID, patient, current station, next, waiting, flags (Not yet active) | Create Visit ID / Walk-in → API-S11; Print → API-S16; Send SMS → API-S15; Allow early entry → API-S14; Transfer → API-S09; Add station → API-S13; search → API-S12 | API-S02 per station (optional) | REQ-04, REQ-22 | Pilot |
| SCR-13 | Pharmacy console (`Pharmacy`) | Move prescriptions through stages and call to counters | Summary: counts per stage, counters C1–C4 with current ticket, TAT median/P90/target; now-serving panel; grid: Visit ID, patient, clinic, items, stage, minutes | Start preparing / Mark ready → API-S17; Call next to counter N → API-S03; Recall → API-S04; No-show → API-S06 (3-call rule applies, same as clinics) | API-S02 | REQ-23, REQ-16 | Skeleton (stages, call), Pilot (full) |
| SCR-21 | Counter arrival screen (`Arrival`) | The clinic counter's QR scanner: the patient scans the slip or phone QR on arrival (REQ-43) | Scan box kept focused for the wedge scanner; waiting count; result card: large ticket, masked name, "*n* ahead · about *m* min", or "already recorded at hh:mm", or the reason (not at this station, not checked in, expired, unknown); clears after a few seconds | Scan or typed number → API-S22 | API-S02 (EV-14 updates the call panel's presence column) | REQ-43 | **Built 10 Dec 2026** (`staff-web` `/arrive/:stationId`) |

## 4. Public displays

| Id | Screen (canvas file) | Purpose | Data shown | Source | REQ | Delivery |
|---|---|---|---|---|---|---|
| SCR-14 | Waiting-area TV (`TV`) | Announce calls for one or more stations | Area name, clock, "Now calling" ticket + room, recent calls (ticket + room, priority flag), footer note; audio clip per call in 4 languages | API-D04 (EV-03, EV-04, EV-08, EV-12), fallback API-D05; clips API-D08 | REQ-25, REQ-37 | Skeleton (visual), Pilot (audio) |
| SCR-15 | Room door display (`DoorDisplay`) | Outside each consultation room | Room, station, doctor on duty (name allowed: staff, not patient), "Please enter" ticket, next three | API-D06 (EV-03..EV-06), fallback API-D07 | REQ-26, REQ-37 | Skeleton |

Both show numbers only (INV-9). The TV artboard is 1238×662 on the canvas but the app targets 1920×1080 and 1280×720 panels.

## 5. Management and admin screens (inside the HIS)

| Id | Screen (canvas file) | Purpose | Data shown | Actions → API | REQ | Delivery |
|---|---|---|---|---|---|---|
| SCR-16 | Management dashboard (`Dashboard`) | Live KPIs with drill-down | Patients today (checked in, in hospital, done, no-show %), waiting time per station (median), KPI tiles (door-to-doctor, pharmacy TAT, no-show, satisfaction), notification split (push / SMS / failed), station grid (waiting, median, P90, status Normal / Near target / Over target), peak-hour heatmap, alerts | Date and department filters, Export → API-A10, API-A11, API-A12 | REQ-31 | Skeleton (API-A10), Pilot |
| SCR-17 | Reports (`Reports`) | Generate, export and schedule | Parameters (type, from, to, department); catalogue of 7 reports with descriptions; scheduled reports (name, schedule, recipients) | Generate / PDF / Excel → API-A13; Add / Edit / Delete schedule → API-A14 | REQ-32 | Pilot |
| SCR-18 | HIS integration monitor (`Integration`) | Health of the HIS link | Connection status, last message, latency; messages today by type (ADT, SIU, ORM, RDE); API calls (call-next, serve-complete, transfer); DLQ and retries; log grid (time, direction, type, reference, status) | Filters → API-A07; Retry → API-A08; health → API-A09 | REQ-30 | Pilot (API-A09 in skeleton) |
| SCR-19 | Admin: stations and rules (`AdminRules`) | Configure stations and the journey engine | Station grid (name, HIS code, counters/rooms, hours, capacity, status); rules grid (type, rule text, note) | Add / Edit station → API-A02; Add / Edit rule → API-A03 | REQ-28, REQ-15 | Pilot (seeded in skeleton) |
| SCR-20 | Admin: notifications and priority (`AdminNotify`) | Configure channels, schedule, templates, priority | Channels (Web Push on, SMS fallback on, WhatsApp off); schedule (reminders, 5 left, called, no-show); template editor with language and placeholders; priority grid (category, prefix, weight, source) | Save → API-A05, API-A04 | REQ-29, REQ-18 | Pilot |

### Reports catalogue (SCR-17)

| Report | Content | Source |
|---|---|---|
| Wait time per station | Median, P90, % within target; daily and monthly | CallEvent, KpiSnapshot |
| Pharmacy TAT | Screening, preparation and dispensing time per prescription | QueueEntry stages |
| No-shows and attendance | No-show rate, reminder confirmations, reschedules per clinic | Appointment, Notification |
| Counter productivity | Throughput per counter or room per hour | CallEvent |
| Notifications and SMS cost | Push vs SMS, failure rate, estimated savings | Notification |
| Patient satisfaction | Score 1–5 after the visit, per department | Feedback |
| Period comparison | Waiting time and no-show per clinic, one period against another (replaces the iQMS baseline comparison, withdrawn 6 Dec 2026) | KpiSnapshot |

Scheduled by default: *Daily KPI summary* 17:00 to Director and Deputy Director; *Monthly quality unit report* first working day to the Quality Unit.

## 6. HIS shell: design notes for the Vaadin 7 build

The staff and admin prototypes (6 Dec) imitate the HIS@KKM look so that the content fits the host screens. These are **design notes**, not QMS requirements; the final look follows the HIS theme and components.

- Top bar: menu, hospital and HIS logos, hospital name and department in capitals, date in Gregorian and Hijri, user name, session countdown, bell / help / speaker icons.
- Left rail of HIS module icons; QMS screens open as pages within the HIS navigation.
- Title row: page title, coloured action buttons (staff: Call, Queue, Display, Record, Transfer, Print; admin: Dashboard, Reports, Integration, Rules, Notifications), info and grid icons, filter box.
- Search strip with inputs, dropdowns, Search and Reset; "Show :" filter chips; "Total Record : N"; striped grids; waits in italics as "(n min)"; patient cell as name over "age yrs | Sex | MRN".
- Arial throughout; required fields marked with `*`; dates dd/mm/yyyy.
- Real-time: the HIS does not enable Vaadin `@Push` (the dependency is declared but unused and the servlet is not async-capable), so QMS panels refresh with `UI.setPollInterval` every 3–5 s against API-S01 (or API-S02 consumed server-side if push is enabled later); commands as REST through `qms-client` with `Idempotency-Key`.
- Mount points found in the HIS code (survey of 6 Dec 2026): the per-patient call panel (SCR-11) as a new card in `PatientDashboardView`'s `dashboardPanels` grid or in `PatientHeader`; call buttons on the worklists `TodayEncounterView` and `TodayAppointmentView`; the pharmacy console next to `PharmacyOrderList`; counter, dashboard and admin screens as new View classes registered through `ref_main_menu` and `main_menu_access` rows. New logic goes in subclasses, never in the generated `@DesignRoot` classes.
- Identity and location: `qms-client` sends the HIS session's `uid_userid` and `sessionLocation` with every command ([08 §2](08-security-pdpa.md)); the service point for call-next is derived from `sessionLocation` and may be overridden on screen.
- The existing manual `qms_no` field on `EncounterPagesView` and its display on `TodayEncounterView` are replaced by the ticket read from `qms_visit_link` ([05 §4](05-his-integration.md)).

## 7. Ticket series on screens (8 Dec 2026)

The series model of [02 §8](02-queue-algorithm.md) changes these screens; the rows above stay valid otherwise.

- **SCR-01 / SCR-02 kiosk:** the kiosk chooses the series from the HIS appointment and priority data, so the patient no longer reads the counter card. The slip and SCR-02 show the series and its counters, e.g. "B0157 · Pangkal 2 · Kaunter 5–7". A REDIRECT rule shows its message instead of a ticket (EC-24). A "blood donor" button lets donors declare themselves for series C, verified at the counter.
- **SCR-12 registration counter:** the console calls only the series assigned to the counter; it can remove an unproven category (EC-23) and choose the series for a walk-in.
- **SCR-14 TV:** each call shows its series and counters under the room ("Pangkal 3 · Kaunter 8–10"); device `tv-3` (dev key `dev-tv-3`) shows the main registration hall.
- **SCR-19 admin (QMS `staff-web` `/settings`):** a new tab edits issuing locations, series, counters per series and series rules, with a preview "this patient would get series …".

## 8. Sample data

All screens must be rebuilt on the [canonical dataset](01-domain-model.md#7-canonical-sample-dataset); the current prototypes carry inconsistent sample tickets (the same patient under different numbers, A1033 assigned to two people, FIFO call order). The dataset, not the prototypes, is authoritative for examples and fixtures.

---
*Requirements covered: SCR definitions for REQ-02..REQ-12, REQ-14, REQ-21..REQ-23, REQ-25, REQ-26, REQ-28..REQ-32.*
