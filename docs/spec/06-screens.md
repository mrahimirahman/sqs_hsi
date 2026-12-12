# 06 · Screens

**Owns:** the catalogue of the 20 prototype screens as `SCR-nn`: purpose, audience, data shown, actions and the endpoints and events they use. Behaviour is *referenced*, not redefined: states in [01](01-domain-model.md), ordering in [02](02-queue-algorithm.md), endpoints and events in [04](04-api.md), notifications in [07](07-notifications.md).

Source: the prototype canvases (English and Bahasa Melayu, 20 artboards each, 6 Dec 2026). Patient and display screens are **product designs** for the Angular apps. Staff and admin screens are **flow and content only**: they are rebuilt inside the HIS in Vaadin 7 following the HIS theme (REQ-21, [ADR-0003](../adr/0003-staff-ui-vaadin7-inside-his.md)), except the admin configuration screens SCR-19 and SCR-20, which stay in the QMS `staff-web` app ([ADR-0020](../adr/0020-admin-settings-in-qms-web.md)).

Visual design: since 11 Dec 2026 the Angular apps follow the Stitch "SQS HSI" design system ([design/stitch_hospital_queue_design_system](../design/stitch_hospital_queue_design_system/sqs_hsi_design_system.md): tokens, series colours, kiosk, door, TV and staff mock-ups). The temporary `staff-web` operation views (clinic, counter, pharmacy) imitate the HIS@KKM look of §6 so that they carry over to the Vaadin build.

## 1. Apps and audiences

| App | Technology | Screens | Audience | Auth |
|---|---|---|---|---|
| Kiosk | Angular, 768×1024 touch, `frontend/apps/kiosk` | SCR-01, SCR-02 | Patients at the entrance | Device key |
| Patient PWA | Angular + `@angular/pwa`, phone first, `frontend/apps/patient` | SCR-03 to SCR-10 | Patients on their own phone | Patient token |
| Displays | Angular, `frontend/apps/tv-display`, `door-display` | SCR-14, SCR-15 | Waiting areas, consultation rooms | Device key |
| Staff (HIS) | Vaadin 7 inside HIS via `qms-client`; temporary `frontend/apps/staff-web` in the skeleton | SCR-11 to SCR-13, SCR-21, SCR-23 | Counter, clinic, pharmacy and lab staff | CAS → JWT |
| Management (HIS) | Vaadin 7 inside HIS; the satisfaction report and the wait-time profile of SCR-17 also in `frontend/apps/staff-web` routes `/reports/satisfaction` (§10) and `/reports/wait-profile` (§13) | SCR-16 to SCR-18 | IT unit, management | CAS → JWT, roles ADMIN / MANAGEMENT |
| Admin settings (QMS) | Angular, `frontend/apps/staff-web` route `/settings` (permanent, [ADR-0020](../adr/0020-admin-settings-in-qms-web.md)) | SCR-19, SCR-20 | IT unit | CAS → JWT, role ADMIN |

## 2. Patient screens

| Id | Screen (canvas file) | Purpose | Data shown (source) | Actions → API | Live events | REQ | Delivery |
|---|---|---|---|---|---|---|---|
| SCR-01 | Kiosk: scan MyKad / QR (`KioskWelcome`) | Entry point; language choice; two check-in methods; walk-in redirect; help | Facility name, time, 2 language buttons (BM, EN; Mandarin and Tamil removed from scope on 11 Dec 2026), "Step 1 of 2", counters for walk-ins (config) | Insert MyKad / Scan QR → API-D01; Need help → signals counter (API-D09 note) | — | REQ-03, REQ-14, REQ-48 | Skeleton (QR/MRN), Pilot (MyKad) |
| SCR-02 | Kiosk: Visit ID and journey (`Main`) | Confirm identity, show the ticket and the day's journey | Ticket (large), "one number for N appointments", tracker QR, journey steps with location and hint (Go now / Next / Last), virtual-queue note | Send link to phone → API-D03; Print ticket → API-D02 `print:true` | — | REQ-01, REQ-03, REQ-07 | Skeleton |
| SCR-22 | Kiosk: payment (`Payment`) | Collect the registration fee before the number when the location has self-payment on ([13](13-self-payment.md)) | Amount from the HIS, iPayment DuitNow QR, "waiting for confirmation" with minutes left, Cancel → counter; ended states (failed, cancelled, expired); the ticket slip then shows the receipt number or "exempt" | Check in & pay → API-D10; poll → API-D11; Cancel → API-D12 | — | REQ-39, REQ-40, REQ-41 | **Built 10 Dec 2026** (mock gateway) |
| SCR-03 | PWA: 3-day reminder (`Reminder`) | Reminder landing from push or SMS; confirm or reschedule | Date, arrival slot, appointments list with prep notes, bring-list, notification nudge | I will attend → API-P09; Request a new date → API-P10; Turn on notifications → API-P07 | — | REQ-02, REQ-36 | Pilot |
| SCR-04 | PWA: queue tracker (`Tracker`) | Live position during the visit | Ticket, current station, people ahead, estimate as a range "~15–25 min" with the "Anggaran kasar" hint when confidence is low (§13), now calling, journey checklist with times, virtual-queue note, "Lewat" chip when the late-arrival rule applied (§10), lab messages (counter, fasting note, sample taken, result ready; §13) | Turn on notifications → API-P07; I'm here / Wait elsewhere → API-P05; Remind me about future appointments → API-P17 (§11); Share with a companion → API-P19 (§12); check in by location for a PLANNED visit → API-P18 (§12); companion view (read-only, §12) | API-P04: EV-09, EV-10, EV-11 | REQ-07, REQ-08, REQ-51, REQ-54, REQ-56, REQ-57, REQ-58, REQ-61 | Skeleton |
| SCR-05 | PWA: your turn is called (`Called`) | Full-screen call notice | Ticket, room or counter, station, hold-after-3-calls note | I'm on my way → API-P06; Directions (link); a companion sees "Faham" instead (§12) | EV-10 | REQ-09, REQ-20, REQ-57 | Skeleton (via EV), Pilot (push) |
| SCR-06 | PWA: visit complete (`Done`) | Summary and feedback | Per-station times, total time, next appointment and reminder note, rating 1–5, link expiry notice | Rate → API-P11; Remind me about future appointments → API-P17 (§11) | EV-11 | REQ-10, REQ-13, REQ-54 | Pilot |
| SCR-07 | PWA: find my ticket (`LostTicket`) | Recover position without login | Facility, service, number inputs; result card with status and people ahead | Find ticket → API-P12; Open tracker → API-P13 (adds IC last 4 / MRN step) | — | REQ-11 | Pilot |
| SCR-08 | PWA: facility directory (`Facilities`) | Multi-site entry point | Search, type filter, facility cards with services and hours | Today's ticket → SCR-07; Call, Location (links) → API-P14 | — | REQ-12 | Later |
| SCR-09 | PWA: my appointments (`MyAppointments`) | Upcoming HIS appointments, no login | Dated cards: items, Confirmed / Not confirmed / 3-day reminder chip, check-in opening time | Confirm attendance → SCR-03; Scan clinic QR → SCR-10 | — | REQ-06 | Pilot |
| SCR-10 | PWA: self check-in by poster QR (`SelfCheckinPage`, route `/daftar?lokasi=…&kod=…`) | Poster QR → MRN or IC → today's appointment → check in, paying on the phone where the location collects the fee ([13](13-self-payment.md)); no kiosk, no account | Location name, MRN / IC toggle, masked name, today's appointments (time, clinic), series and counters, fee note, declarable categories, window note; already checked in → "See my queue"; errors: no appointment, wrong poster, too many attempts, counter required | Find → API-P01; Check in (& pay) → API-P15 → the phone opens `pay_url`, API-P13 `/return` lands on SCR-03; Check in by location → API-P18 (§12); See my queue → SCR-03 | — | REQ-05, REQ-37, REQ-41, REQ-56 | ★ built 10 Dec 2026 (the phone's camera app opens the poster URL; no in-app camera) |

## 3. Staff screens (inside the HIS)

| Id | Screen (canvas file) | Purpose | Data shown (source) | Actions → API | Live events | REQ | Delivery |
|---|---|---|---|---|---|---|---|
| SCR-11 | Call panel inside HIS (`StaffCall`) | Call the next patient from the patient-record screen | Panel: station and room, now serving ticket + status, counts (waiting, called, done, no-show, priority), chip "Anggaran tunggu (terakhir)" with the predicted wait of the last patient in the queue (§13); grid: Visit ID, status/category label, patient (name, age, sex, MRN, masked IC), appointment time, waiting, journey with ticks | Call next → API-S03; Recall → API-S04; Skip → API-S05; Transfer → API-S09; Done → API-S08 (implicit serve-start per station config); row Call (urgent/out of order, role) → API-S03 with `entry_id`; Rehat / Sambung → API-S23 / API-S24; "Next: …" → API-S25 (§9); capacity alert banner → API-S26 (§10) | API-S02: EV-01..EV-07, EV-12, EV-14, EV-15, EV-16, EV-17, EV-18 | REQ-21, REQ-20, REQ-44, REQ-45, REQ-46, REQ-50, REQ-51, REQ-52, REQ-58 | Skeleton (staff-web), Pilot (Vaadin) |
| SCR-12 | Registration counter console (`Counter`) | Manual check-in, walk-ins, oversight of patients in hospital | Form: MyKad/MRN, priority, first station; patient banner with today's HIS appointments; last ticket; grid: Visit ID, patient, current station, next, waiting, flags (Not yet active) | Create Visit ID / Walk-in → API-S11; Print → API-S16; Send SMS → API-S15; Allow early entry → API-S14; Transfer → API-S09; Add station → API-S13; search → API-S12 | API-S02 per station (optional) | REQ-04, REQ-22 | Pilot |
| SCR-13 | Pharmacy console (`Pharmacy`) | Move prescriptions through stages and call to counters | Summary: counts per stage, counters C1–C4 with current ticket, TAT median/P90/target; now-serving panel; grid: Visit ID, patient, clinic, items, stage, minutes | Start preparing / Mark ready → API-S17; Call next to counter N → API-S03; Recall → API-S04; No-show → API-S06 (3-call rule applies, same as clinics) | API-S02 | REQ-23, REQ-16 | Skeleton (stages, call), Pilot (full) |
| SCR-21 | Counter arrival screen (`Arrival`) | The clinic counter's QR scanner: the patient scans the slip or phone QR on arrival (REQ-43) | Scan box kept focused for the wedge scanner; waiting count; result card: large ticket, masked name, "*n* ahead · about *m* min", or "already recorded at hh:mm", or the reason (not at this station, not checked in, expired, unknown); clears after a few seconds | Scan or typed number → API-S22 | API-S02 (EV-14 updates the call panel's presence column) | REQ-43, REQ-47 | **Built 10 Dec 2026** (`staff-web` `/arrive/:stationId`) |
| SCR-23 | Lab console "Makmal" (`Lab`, `staff-web` `/lab`) | Call patients to the blood-draw counters, record the sample taken, see who still waits for a result (REQ-61) | Summary: counters LAB-C1..C6 with the current ticket, counts (Menunggu, Dipanggil, Diambil, Keputusan sedia), fasting cut-off time; current patient's test names (never results) and chips "Berpuasa · keutamaan hingga hh:mm" / "Berpuasa", "Segera", "Klinik tunggu keputusan"; columns Menunggu / Dipanggil / Diambil / Keputusan sedia (§13) | Call next → API-S03; Recall → API-S04; Skip → API-S05; No-show → API-S06; Sampel diambil → API-S28; board → API-S27 | API-S02: EV-01..EV-07, EV-12, EV-19 | REQ-61 | **Built 11 Dec 2026** (`staff-web`, HIS@KKM chrome; Vaadin build with E9.3) |

## 4. Public displays

| Id | Screen (canvas file) | Purpose | Data shown | Source | REQ | Delivery |
|---|---|---|---|---|---|---|
| SCR-14 | Waiting-area TV (`TV`) | Announce calls for one or more stations | Area name, clock, "Now calling" ticket + room, recent calls (ticket + room, priority flag), footer note; audio clip per call in BM and EN | API-D04 (EV-03, EV-04, EV-08, EV-12), fallback API-D05; clips API-D08 | REQ-25, REQ-37, REQ-49, REQ-55 | Skeleton (visual), Pilot (audio; BM and EN built 11 Dec 2026, §11) |
| SCR-15 | Room door display (`DoorDisplay`) | Outside each consultation room | Room, station, doctor on duty (name allowed: staff, not patient), "Please enter" ticket, next three | API-D06 (EV-03..EV-06, EV-15, EV-16), fallback API-D07 | REQ-26, REQ-37, REQ-44 | Skeleton |

Both show numbers only (INV-9). The TV artboard is 1238×662 on the canvas but the app targets 1920×1080 and 1280×720 panels.

## 5. Management and admin screens (inside the HIS)

| Id | Screen (canvas file) | Purpose | Data shown | Actions → API | REQ | Delivery |
|---|---|---|---|---|---|---|
| SCR-16 | Management dashboard (`Dashboard`) | Live KPIs with drill-down | Patients today (checked in, in hospital, done, no-show %), waiting time per station (median), KPI tiles (door-to-doctor, pharmacy TAT, no-show, satisfaction), notification split (push / SMS / failed), station grid (waiting, median, P90, status Normal / Near target / Over target), peak-hour heatmap, alerts | Date and department filters, Export → API-A10, API-A11, API-A12 | REQ-31 | Skeleton (API-A10), Pilot |
| SCR-17 | Reports (`Reports`) | Generate, export and schedule | Parameters (type, from, to, department); catalogue of 7 reports with descriptions; scheduled reports (name, schedule, recipients) | Generate / PDF / Excel → API-A13; Add / Edit / Delete schedule → API-A14; wait-time profile → API-A25, rebuild → API-A26 (§13) | REQ-32, REQ-53, REQ-58 | Pilot; satisfaction report (§10) and wait-time profile page (§13) built 11 Dec 2026 in `staff-web` |
| SCR-18 | HIS integration monitor (`Integration`) | Health of the HIS link | Connection status, last message, latency; messages today by type (ADT, SIU, ORM, RDE); API calls (call-next, serve-complete, transfer); DLQ and retries; log grid (time, direction, type, reference, status) | Filters → API-A07; Retry → API-A08; health → API-A09 | REQ-30 | Pilot (API-A09 in skeleton) |
| SCR-19 | Admin: stations and rules (`AdminRules`) | Configure stations and the journey engine | Station grid (name, HIS code, counters/rooms, hours, capacity, status); rules grid (type, rule text, note) | Add / Edit station → API-A02; Add / Edit rule → API-A03; tabs "Peraturan giliran" → API-A20 and "Amaran kapasiti" → API-A22 (§10); tab "Lokasi & aliran", section "Daftar masuk melalui lokasi" → API-A24 (§12) | REQ-28, REQ-15, REQ-50, REQ-51, REQ-52, REQ-56 | Pilot (seeded in skeleton; queue rules, capacity alert and geofence sections built 11 Dec 2026) |
| SCR-20 | Admin: notifications and priority (`AdminNotify`) | Configure channels, schedule, templates, priority | Channels (Web Push on, SMS fallback on, WhatsApp off); schedule (reminders, 5 left, called, no-show); template editor with language and placeholders; priority grid (category, prefix, weight, source) | Save → API-A05, API-A04 | REQ-29, REQ-18 | Pilot |

### Reports catalogue (SCR-17)

| Report | Content | Source |
|---|---|---|
| Wait time per station | Median, P90, % within target; daily and monthly | CallEvent, KpiSnapshot |
| Pharmacy TAT | Screening, preparation and dispensing time per prescription | QueueEntry stages |
| No-shows and attendance | No-show rate, reminder confirmations, reschedules per clinic | Appointment, Notification |
| Counter productivity | Throughput per counter or room per hour | CallEvent |
| Notifications and SMS cost | Push vs SMS, failure rate, estimated savings | Notification |
| Patient satisfaction | Score 1–5 after the visit per clinic and day: ratings, average, distribution, response rate, daily trend (REQ-53; built 11 Dec 2026 as API-A13 type `satisfaction`, JSON and CSV) | Feedback, QueueEntry, Visit |
| Period comparison | Waiting time and no-show per clinic, one period against another (replaces the iQMS baseline comparison, withdrawn 6 Dec 2026) | KpiSnapshot |
| Wait-time profile | Median and P80 wait and service time per station, weekday and hour, served per hour and rooms open over the last `PREDICTION_HISTORY_WEEKS` weeks: the history behind the tracker's range (REQ-58; built 11 Dec 2026 as API-A25 and the page `/reports/wait-profile`, §13; no PDF or Excel) | StationWaitProfile |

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

## 9. Staff operations and displays (11 Dec 2026)

Built on 11 Dec 2026 in the Angular apps (`staff-web`, `door-display`, `tv-display`, `kiosk`); the rows above stay valid otherwise.

- **SCR-11 call panel, room on break (REQ-44):** a *Rehat* / *Sambung* toggle beside Call next calls API-S23 / API-S24. While the room is on break an amber "Bilik berehat" banner shows and Call next is disabled; the server refuses call-next with 409 `SERVICE_POINT_PAUSED` anyway. *Rehat* is refused while a patient is at the door or being served (EC-35). Not yet built: a reason input (the API accepts `reason`).
- **SCR-11 next-patient preview (REQ-45):** "Seterusnya: A0024" (or "Seterusnya: tiada") under Call next, from API-S25, reloaded with every queue reload.
- **SCR-11 "Tiba sahaja" filter (REQ-46):** a chip on the grid's filter row lists only entries with `arrived_at` (REQ-43); filtering is in the browser on API-S01 data.
- **SCR-15 door display (REQ-44):** while the room is on break the door shows an amber "Rehat · On break" badge and "Sila tunggu" and no number, from EV-15 / EV-16 or the API-D07 `paused` fields.
- **SCR-21 counter arrival, today's arrivals (REQ-47):** under the scan box a "Ketibaan hari ini" table lists the station's entries from the station queue (API-S01): ticket, masked name, appointment time, status, and "Tiba hh:mm" or "Belum tiba". Arrived patients come first, latest arrival first, then the not-arrived by appointment time; the header counts *Tiba* and *Belum tiba*. No new endpoint.
- **SCR-01 / SCR-02 kiosk identify step (REQ-48):** an *ABC* / *123* key switches between the digit pad and a QWERTY A–Z keyboard; keys are 64 px.
- **SCR-14 TV grouped by series (REQ-49):** a TV whose stations are of type REGISTRATION shows one column per series (A, B, C) in the series colour, headed "Pangkal *n* · Kaunter *x*–*y*", with the current call and the last three calls of that series ([02 §8.4](02-queue-algorithm.md)). Clinic TVs keep one column per station. Not yet built: a waiting count per series; before the day's first call the registration TV shows a single station column. Pause events (EV-15, EV-16) are not sent to TVs.

## 10. Queue rules, alerts and reports (11 Dec 2026)

Built on 11 Dec 2026 in `staff-web` and the patient PWA; the rows above stay valid otherwise.

- **SCR-11 call panel chips (REQ-50, REQ-51):** a grid row shows "Diulang giliran" when `requeue_count` > 0 (put back by the automatic no-show rule, [02 §6.1](02-queue-algorithm.md)) and "Lewat" when `late` is set, with the minutes late in the tooltip ([02 §6.2](02-queue-algorithm.md)); both from API-S01.
- **SCR-11 capacity alert banner (REQ-52):** an amber banner (`data-testid="capacity-alert"`) above the grid while the station has an active alert, e.g. "Masa menunggu melebihi 45 min di Klinik Ortopedik" or "Barisan menunggu mencapai 30 pesakit", with the current value and the time raised; loaded from API-S26 and updated by EV-17 / EV-18 on API-S02.
- **SCR-04 tracker (REQ-51):** a "Lewat" chip beside the position when the tracker position has `late` (API-P03, EV-09); the position is otherwise unchanged.
- **SCR-19 settings tab "Peraturan giliran" (REQ-50, REQ-51):** one row per station: *Tidak hadir automatik* on/off, *Selepas panggilan* (empty = `MAX_CALLS`), *Ulang giliran sekali*, *Lewat selepas (min)* (empty = off), with `MAX_CALLS` and `CALL_TIMEOUT_MIN` shown read-only from the station view; saves through API-A20.
- **SCR-19 settings tab "Amaran kapasiti" (REQ-52):** per station the wait threshold (minutes) and the waiting-count threshold (empty = off), the current load and state (Normal, Amaran aktif, Mati); below, the active alerts and a 7-day history (kind, value / threshold, peak, raised, cleared); API-A22.
- **SCR-17 satisfaction report "Laporan kepuasan" (REQ-53):** `staff-web` route `/reports/satisfaction`, roles ADMIN or MANAGEMENT, in the SQS design chrome rather than the HIS look. Date range (default the last 7 days), tiles (ratings, average, response rate, completed visits), a per-clinic table (ratings, average, distribution 1–5, completed visits, response rate), a daily trend of the average as an inline SVG line, and *Muat turun CSV*; API-A13 type `satisfaction`. The other six reports, PDF/Excel and schedules remain Pilot in the Vaadin build.

## 11. Reminders and TV audio (11 Dec 2026)

Built on 11 Dec 2026 in the patient PWA and `tv-display`; the rows above stay valid otherwise.

- **SCR-04 / SCR-06 tracker, reminder card (REQ-54):** a card on the waiting screen and on the done screen, "Ingatkan saya untuk temujanji akan datang", subscribes this browser for day-before appointment reminders through API-P17 ([07 §8](07-notifications.md)); once on, the card says so and offers "Matikan peringatan" (API-P17 DELETE). Separate from "Hidupkan notifikasi" (API-P07), which covers this visit only. The choice is remembered in the browser per visit; the page never receives the patient id.
- **SCR-14 TV, voice announcements (REQ-55):** every call is announced with a chime, then BM, then EN, from recorded clips with the browser voice as fallback ([07 §9](07-notifications.md)); the footer shows the sentence being spoken. When the browser blocks autoplay a full-screen overlay "Hidupkan bunyi" asks for one tap, and the choice is remembered; `?audio=on|off` and `?voice=both|ms|en|en,ms` in the TV's URL set sound and languages per device. The clips shipped today are placeholders (OQ-29).

## 12. Check-in by location and companions (11 Dec 2026)

Built on 11 Dec 2026 in the patient PWA and `staff-web`; the rows above stay valid otherwise.

- **SCR-10 `/daftar`, check in by location (REQ-56):** under the lookup result, when API-P18 GET says the facility switch is on and the appointment is eligible, a card "Sudah sampai di hospital?" offers "Daftar masuk sekarang — anda di hospital". The consent line ("Lokasi anda hanya digunakan sekali … dan tidak disimpan") is shown before the browser's permission prompt; the tap takes one high-accuracy fix and sends it to API-P18 POST. States: *asking* (Menyemak lokasi anda…), *sending*, *too far* (about *n* m away, opens within the radius), *low accuracy* (±*n* m; retry outdoors or use the kiosk), *denied*, *unavailable*, *disabled* and *error*, each pointing to the kiosk or counter; success continues exactly as API-P15 (number, or `pay_url`). The existing "Daftar masuk & bayar" button stays and is the `location_unverified` path ([08 §4](08-security-pdpa.md)). The page never receives the facility centre.
- **SCR-04 tracker, check in by location (REQ-56):** the same component on the tracker of a PLANNED visit (tracker token, API-P18). Not reachable yet: nothing issues tracker tokens for PLANNED visits today.
- **SCR-04 tracker, "Kongsi dengan peneman" (REQ-57):** a card on the waiting screen creates a companion link (API-P19) and shows it once as a QR code ("Minta peneman anda imbas kod QR ini"), with *Salin pautan* and the phone's share sheet (Web Share) where available; below, "Pautan peneman aktif (*n*/`COMPANION_MAX`)" lists each link with its time and "notifikasi hidup", each with *Batalkan*. At the maximum it says to revoke one first.
- **SCR-04 / SCR-05 / SCR-06 companion view (REQ-57):** opened from a companion link, the tracker shows the banner "Anda mengikuti giliran sebagai peneman · Paparan sahaja" and the masked name, and hides presence, *I'm on my way*, the rating, the reminder card, the share card and check-in by location; "Hidupkan notifikasi" (API-P07) stays. The called screen offers "Faham" to dismiss it. A revoked link shows "Pautan peneman ini telah dibatalkan"; an expired one the usual expiry page.
- **SCR-19 settings tab "Lokasi & aliran", section "Daftar masuk melalui lokasi" (REQ-56):** latitude, longitude, radius (50–2000 m, default `GEOFENCE_RADIUS_M`), the on/off switch and a note on `GEOFENCE_MAX_ACCURACY_M`; ADMIN edits, MANAGEMENT reads; API-A24.
- **Not built:** the counter screens (SCR-12, SCR-21) do not yet show whether a check-in was location-verified or `location_unverified`.

## 13. Wait-time prediction and the lab queue (11 Dec 2026)

Built on 11 Dec 2026 in the patient PWA and `staff-web`; the rows above stay valid otherwise.

- **SCR-04 tracker, estimate as a range (REQ-58):** the position card shows "~15–25 min" from `estimate_range` (API-P03, EV-09, [02 §7](02-queue-algorithm.md)) and falls back to "~N min" when low and high coincide; when `estimate_confidence` is `low` the hint "Anggaran kasar: data giliran lepas masih sedikit." / "Rough estimate: little queue history yet." appears under it. Not yet: the reason line ("Monday history, 2 rooms open"); the kiosk slip (SCR-02) and the TV (SCR-14) keep the single figure.
- **SCR-11 call panel, chip "Anggaran tunggu (terakhir)" (REQ-58):** beside the counts, the predicted wait of the last eligible patient in the queue, as a range, from API-S01 `station.expected_wait`; the tooltip names the number ahead and the source, and says that rooms on break are not counted.
- **SCR-17 "Profil masa menunggu" (REQ-58):** `staff-web` route `/reports/wait-profile`, roles ADMIN or MANAGEMENT, SQS design chrome. Station and weekday selects (Isnin..Ahad); inline SVG bars of the median wait per hour with a P80 tick above each bar and a legend ("P80: 8 daripada 10 pesakit dipanggil dalam masa ini"); a table view per hour (wait median and P80, service median, served per hour, rooms open, samples); the history window and build time; "Profil belum dibina" before the first build and an empty state for a station-day without history; *Bina semula* (API-A26) for ADMIN only, confirming the rows and stations rebuilt. Data from API-A25.
- **SCR-23 lab console "Makmal" (REQ-61):** the row in §3. HIS@KKM chrome like the call panel; the hint "Pilih kaunter dan panggil pesakit seterusnya; tekan *Sampel diambil* selepas pengambilan darah." The board (API-S27) refreshes on EV-02 and EV-19 from API-S02. The *Diambil* and *Keputusan sedia* columns list open visits only (a completed visit drops off). The nav tile "Makmal" shows for role LAB (new StaffRole, offered by the dev login API-S20), for ADMIN, or when the token's stations include a LAB station.
- **SCR-04 tracker, lab messages (REQ-61):** from `lab` in API-P03 and `lab_stage` in EV-09: called → "Sila ke Makmal darah, Kaunter *n*"; a fasting order adds "Anda berpuasa: jangan makan atau minum (kecuali air kosong) sehingga sampel darah diambil."; after the draw "Sampel diambil — sila ke {klinik}" when a clinic is live, or "Sampel diambil — tunggu keputusan" while the clinic waits for the result (EC-53); "Keputusan sedia — sila ke {klinik}" once MSG-09 released the clinic. The patient never sees test names or results.
- **SCR-14 TV at the lab:** device `tv-lab` (dev key `dev-tv-lab`, station LAB-01, migration V16) uses the ordinary per-station layout; nothing lab-specific on the TV.
- **Not built:** the range on the kiosk and TV and the tracker reason line (REQ-58); a settings field for the rule setting `during_consultation` ([03 §3.1](03-journey-rules.md), API-A03 only); lab TAT on the dashboard (SCR-16); `SPM_COLLECTED` from the HIS (OQ-31).
## 14. Family group (11 Dec 2026)

Built on 11 Dec 2026 (REQ-62, [02 §13](02-queue-algorithm.md)); the rows above stay valid otherwise.

- **SCR-02 kiosk slip, "Daftar ahli keluarga seterusnya":** a secondary button under the slip for a fresh number (not for a number shown again after 409) while the group has room (`GROUP_MAX` 4). It returns to the MRN screen with the ticket just issued as the anchor; the next check-in sends `group_token` (API-D02, or API-D10 where self-payment is on). The slip then shows "Keluarga: 2 nombor, dipanggil berturut-turut ke bilik yang sama" with every member's number as a chip, the current one highlighted. "Selesai" forgets the family.
- **SCR-04 tracker, family strip:** above the status card, "Tiket keluarga (2)" with one chip per member (ticket and a coarse status: Menunggu / Dipanggil / Selesai); tapping a sibling calls API-P20 once (tokens kept in `sessionStorage` for the browser session) and opens that tracker. "Tambah ahli keluarga" appears when this phone came through the poster QR (SCR-10 remembers the poster) and the group has room; it opens SCR-10 with `kumpulan=<token>`. A companion link never sees the strip (API-P03 omits `group` for a companion).
- **SCR-10 phone check-in, family mode:** with `kumpulan` in the URL the page shows the chip "Mendaftar ahli keluarga …" and sends `group_token` on API-P15 (with or without payment); the new tracker opens with the family strip.
- **SCR-11 call panel:** a family icon beside the ticket of every member (`group_size` > 1) with the tooltip "Kumpulan keluarga: n tiket, dipanggil berturut-turut ke bilik yang sama". The "Next:" preview (API-S25) and call-next (API-S03) follow the rules of 02 §13.
- **Not built:** a guardian name or phone on the group (PDPA: the group carries no personal data, OQ-32); merging two existing visits into a group after check-in (counter staff re-register the second patient instead); a family across two issuing locations; the printed slip lists the family's numbers only on the second slip.


---
*Requirements covered: SCR definitions for REQ-02..REQ-12, REQ-14, REQ-21..REQ-23, REQ-25, REQ-26, REQ-28..REQ-32, REQ-44..REQ-58, REQ-61, REQ-62.*
