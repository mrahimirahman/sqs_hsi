# 00 · Overview

**Status:** Draft v0.2 · English master · Requirements are provisional (`REQ-nn`) until reconciled with the SRS (see [source/README.md](../source/README.md)).

> **Scope confirmations, 6 Dec 2026.** (1) The project team is the **HIS vendor** and holds the HIS source code (`C:\hsi\hiskkm`): the Vaadin 7 screens and the integration are built by the project team, the Interface Control Document becomes an internal interface specification, and the "vendor cooperation" risk is withdrawn ([ADR-0017](../adr/0017-in-house-his-integration.md)). (2) There is **no iQMS data migration** and no constraint from iQMS ([12](12-migration-iqms.md)). (3) **Production hosting** (MyGovCloud or hospital servers) is decided later, once the system is ready; development and UAT run on the project team's infrastructure ([plan/04](../plan/04-environments-cicd.md), OQ-14).

## 1. Purpose

Hospital Sultan Ismail (HSI) runs iQMS today: a separate queue number at every station, patients who dare not leave the waiting area, no managed order between lab, clinic and pharmacy, staff switching between the HIS and iQMS, no appointment reminders, and KPIs that cannot be seen across stations.

The new Queue Management System (QMS) gives each patient **one Visit ID for all appointments on the same day**, orders the stations automatically (lab first so results are ready, pharmacy last, billing when there is a charge), lets patients wait anywhere and be told when their turn is near, lets staff **call the next patient from inside the HIS**, and gives management live KPIs. It replaces iQMS clinic by clinic.

Five outcomes the system must achieve (from the proposal deck):

1. One Visit ID per patient per day.
2. A less crowded waiting area through a virtual queue.
3. One system for staff: call from the HIS screen.
4. Fewer no-shows through reminders with confirm / reschedule.
5. Real-time KPIs from hospital down to station.

## 2. Scope

| Phase | Weeks | Scope | Exit criterion |
|---|---|---|---|
| 0 · Discovery & integration spec | 1–6 | iQMS hardware inventory, internal HIS interface specification derived from the HIS source, pilot station list and HIS codes, KPI targets, dev and UAT environments | Integration spec signed off by the team and HSI IT |
| 1 · **Pilot** | 7–24 | Specialist clinics + outpatient pharmacy at HSI, all patient channels, staff screens in HIS, admin, KPI, iQMS switched off clinic by clinic | Stable 4 weeks after go-live |
| 2 · Lab | +10 | Blood lab as a journey station with its own queue (a first slice, REQ-61, was built on 11 Dec 2026 against the mock HIS; the HIS capture points and lab TAT remain) | Lab TAT visible |
| 3 · Whole hospital | +16 | Remaining clinics and counters; multi-facility readiness | SLA 99.5 %+ |

The **walking skeleton** (first build increment, [plan/01](../plan/01-walking-skeleton.md)) is a thin end-to-end slice of Phase 1 with a mocked HIS.

**Out of scope for the pilot:** patient accounts or logins, WhatsApp channel, appointment booking (stays in HIS), payment at counters other than self-check-in (REQ-40 covers self-check-in only), inpatient queues, native mobile apps, a second hospital, iQMS data migration.

## 3. Actors

| Actor | Who | Interacts through |
|---|---|---|
| Patient | Outpatient with one or more HIS appointments today, or a walk-in | Kiosk, PWA on own phone, TV and door displays, SMS |
| Companion | Family member acting for an elderly or disabled patient | Same as patient |
| Counter staff | Registration counter clerk | Counter console (Vaadin 7 inside HIS) |
| Clinic staff | Doctor or nurse in a consultation room | Call panel inside the HIS patient record |
| Pharmacist | Outpatient pharmacy staff at screening, preparation and dispensing | Pharmacy console (Vaadin 7) |
| Administrator | Hospital IT unit | QMS settings in `staff-web` (stations, rules, ticket series, notifications, [ADR-0020](../adr/0020-admin-settings-in-qms-web.md)); integration monitor in the HIS (Vaadin 7) |
| Management | Director, deputy, Quality Unit | KPI dashboard, reports, scheduled email |
| HIS | HIS@KKM (Vaadin 7 / Hibernate / JDK 8), maintained by the project team, source in `C:\hsi\hiskkm` | HIS-side outbox or HL7 interface; read-only views + CDC as fallback ([05](05-his-integration.md)) |
| Devices | Kiosks, TVs, room-door displays, edge node | Device API with per-device keys |

## 4. System context

```mermaid
flowchart LR
  subgraph Hospital LAN
    HIS[HIS@KKM<br/>Vaadin 7 · JDK 8<br/>source held by the project team]
    VS[Staff & management screens<br/>Vaadin 7 in HIS · qms-client]
    ADM[QMS settings<br/>staff-web /settings · Angular]
    HISDB[(HIS database<br/>qms_outbox table · read-only views)]
    KIOSK[Kiosk<br/>MyKad / QR]
    TV[TV + door displays]
    EDGE[Edge node<br/>display relay · audio cache]
  end
  subgraph QMS hosting: MyGovCloud or HSI servers, decided later
    GW[Gateway + CAS 3.6]
    CORE[qms-core<br/>Spring Boot 4 modulith]
    ADP[his-adapter<br/>outbox relay · HL7 · CDC]
    NW[notification-worker<br/>Web Push · SMS]
    PG[(PostgreSQL)]
    RD[(Redis)]
    MQ[(RabbitMQ)]
  end
  PWA[Patient PWA<br/>Angular]
  HISDB -- outbox rows / CDC --> ADP
  HIS -. HL7 if an interface engine exists .-> ADP
  ADP -- Visit ID + timestamps --> HISDB
  ADP <--> MQ <--> CORE
  VS -- REST + @Push --> GW --> CORE
  ADM -- REST --> GW
  KIOSK & TV & EDGE -- REST / SSE --> GW
  PWA -- REST / SSE --> GW
  CORE --> PG & RD
  CORE --> MQ --> NW
  NW -- push / SMS --> PWA
```

Data ownership: the **master queue table lives in the QMS database**; the HIS keeps only the Visit ID and key timestamps that the QMS sends back ([ADR-0010](../adr/0010-queue-numbers-in-qms-his-holds-visit-id.md)). The QMS never writes to existing HIS tables; a QMS-owned table inside the HIS schema, written only by the adapter, is allowed ([ADR-0017](../adr/0017-in-house-his-integration.md)).

## 5. Requirement register (provisional)

Identifiers are `REQ-nn` until mapped to the SRS `FR-nn`. *Status* and *Delivery* follow the legend in [docs/README.md](../README.md). The detailed behaviour lives in the file named in *Spec*.

### Patient

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-01 | One Visit ID per patient per facility per day covers every appointment and every station visited that day. | Settled | Skeleton | 01 |
| REQ-02 | Appointment reminder 3 days and 1 day before, by Web Push or SMS, with *I will attend* and *Request a new date*. | Settled | Pilot | 07 |
| REQ-03 | Check-in at a kiosk by MyKad (local reader agent) or by scanning the QR from the SMS or appointment slip; prints or sends the ticket. | Settled | Skeleton (QR/MRN), Pilot (MyKad) | 06, 04 |
| REQ-04 | Check-in at the registration counter, including walk-ins without an appointment, priority category, print ticket, send SMS link. | Settled | Pilot | 06, 04 |
| REQ-05 | Self check-in by scanning the clinic's poster QR and entering IC or MRN; matches only today's appointments at that clinic; shows a masked name; limited attempts; location check; opens `CHECK_IN_WINDOW_MIN` before the appointment; counter staff may allow early entry. | Settled | Pilot | 02, 06, 08 |
| REQ-06 | *My appointments*: upcoming HIS appointments without login, with Confirmed / Not confirmed / Reminder states and the check-in opening time. | Settled | Pilot | 06 |
| REQ-07 | Queue tracker on the patient's phone: people ahead, estimated wait, journey progress, number now being called; live updates without refresh. | Settled | Skeleton | 02, 04, 06 |
| REQ-08 | Virtual queue: the patient may wait anywhere and is notified when `FIVE_LEFT_THRESHOLD` numbers remain; calls to virtual patients are held when the waiting area is over capacity. | Settled | Pilot (notification), Skeleton (position) | 02, 07 |
| REQ-09 | When called, the patient is told the room or counter on the phone, the TV and the room door; the patient can answer *I'm on my way*. | Settled | Skeleton (displays), Pilot (push) | 04, 06 |
| REQ-10 | At the end of the visit: time per station, total time, next appointment, satisfaction rating 1–5. | Settled | Pilot | 06 |
| REQ-11 | *Find my ticket*: facility + service + ticket number recovers today's ticket; no name or IC. | Settled | Pilot | 06, 08 |
| REQ-12 | Facility directory listing hospitals and health clinics on the QMS, with today's ticket, call and location actions. | Settled | Later | 06 |
| REQ-13 | Patient links are opaque tokens that expire at the end of the service day; there are no patient accounts. | Settled | Skeleton | 08 |
| REQ-14 | Patient screens, notifications and voice announcements in Bahasa Melayu and English only. Mandarin and Tamil removed from scope on 11 Dec 2026 (user decision). | Settled | Skeleton (screens), Pilot (audio) | 06, 07 |

### Journey and queue

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-15 | A journey engine orders the day's stations from configurable rules (Dependency, Last, Conditional, Load balancing, Virtual queue) without code changes. | Settled | Skeleton (Dependency, Last) | 03 |
| REQ-16 | The pharmacy step is created automatically when the HIS issues a prescription; the patient is called only when the medicine is ready. | Settled | Skeleton | 03, 01 |
| REQ-17 | A billing-counter step is inserted after the clinic and before the pharmacy when the HIS records a charge. | Settled (feed from the HIS code survey, OQ-06) | Pilot | 03, 05 |
| REQ-18 | Priority categories: elderly (60+ Malaysian citizen), OKU, pensioner and blood donor are served at the priority series at registration; elderly, OKU and pregnant carry `WEIGHT_PRIORITY` in clinics; urgent by doctor's order goes to the front. Revised 8 Dec 2026. | Settled | Skeleton (weights), Pilot (series) | 02 |
| REQ-19 | Ticket numbers `{series}{NNNN}` are unique per facility per day per series. | Settled | Skeleton | 02 |
| REQ-20 | A patient who does not appear after `MAX_CALLS` calls becomes a no-show, is held and remains recallable; re-check-in rejoins the queue. | Settled | Skeleton | 02, 01 |

### Staff

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-21 | Call panel inside the HIS patient-record screen: call next, recall, skip, transfer, done to next station; live queue with priority labels and journey progress. | Settled | Skeleton (temporary staff-web), Pilot (Vaadin 7) | 06, 04 |
| REQ-22 | Registration counter console: manual check-in by MyKad or MRN, priority, first station, walk-in, print, SMS, patients-in-hospital grid, transfer, add station, allow early entry. | Settled | Pilot | 06, 04 |
| REQ-23 | Pharmacy console: prescriptions move Screening → Preparation → Ready; call to a dispensing counter, recall, no-show; TAT median and P90. | Settled | Skeleton (stages, call), Pilot (full) | 06, 02 |
| REQ-24 | Staff sign in with the existing CAS 3.6 SSO; every staff command is written to an audit trail. | Settled | Pilot (dev login in skeleton) | 08 |

### Displays and devices

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-25 | Waiting-area TV shows the number now called with room, and recent calls; numbers only; voice announcement in BM and EN (REQ-14); polling fallback when live updates drop. | Settled | Skeleton (visual), Pilot (audio) | 06, 04, 07 |
| REQ-26 | Room-door display shows the current number and the next three. | Settled | Skeleton | 06, 04 |
| REQ-27 | Kiosk falls back to "please go to the counter" when offline; an edge node relays displays and caches audio clips during outages. | Settled | Pilot | 09 |

### Administration and management

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-28 | Configure facilities, stations (HIS code, service points, hours, capacity, status) and sequencing rules in the admin screens. | Settled | Pilot (seed data in skeleton) | 03, 06 |
| REQ-29 | Configure notification channels, schedule, message templates (BM/EN, at most `SMS_MAX_CHARS`, no name or diagnosis) and priority categories. | Settled | Pilot | 07 |
| REQ-30 | HIS integration monitor: connection status, messages per type, API calls, dead-letter queue with retry, message log. | Settled | Pilot | 05, 06 |
| REQ-31 | KPI dashboard: check-ins, door-to-doctor, pharmacy TAT, no-show rate, satisfaction, wait median and P90 per station, push vs SMS share, peak-hour heatmap, alerts; drill-down hospital → department → station. | Settled | Skeleton (summary API), Pilot | 06, 09 |
| REQ-32 | Reports with PDF and Excel export and scheduled email (daily 17:00, monthly). | Settled | Pilot | 06 |

### Integration

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-33 | Receive appointments, patient demographics, lab orders, prescriptions and charges from the HIS through an HIS-side outbox (or HL7 where an interface engine exists), with read-only views + CDC as fallback. | Settled (mechanism per [ADR-0017](../adr/0017-in-house-his-integration.md)) | Skeleton (mock), Pilot | 05 |
| REQ-34 | Send the Visit ID and key timestamps to the HIS (SIU^S14 or a QMS-owned table in the HIS schema); never write to existing HIS tables; HIS actions (opening an encounter, recording a payment) go through HIS service calls ([ADR-0019](../adr/0019-auto-encounter-and-ipayment-at-check-in.md)). | Settled (transport: OQ-02) | Skeleton (mock), Pilot | 05 |
| REQ-35 | Staff screens in the HIS call the QMS REST API with service credentials and the CAS identity; the API accepts calls only from the HIS server address. | Settled | Pilot | 04, 08 |

### Notifications and privacy

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-36 | Web Push is the primary channel; SMS is sent when the patient has no push subscription or the push is not delivered within `SMS_FALLBACK_SEC`. | Settled | Pilot | 07 |
| REQ-37 | Public displays show numbers only; logs and messages never carry the IC number or a diagnosis; names are masked where a patient could see another's; data is minimised and retained per policy. | Settled | Skeleton | 08 |
| REQ-38 | Ticket series are configured per issuing location: letter, counters, selection by department or priority category, redirect to another location. HSI's main registration uses A (counters 1–4), B (5–7) and C (8–10, priority groups), and dental is redirected ([source](../source/hsi-registration-series-2026-12-08.md)). | Settled | Pilot | 02 |

### Self-check-in, payment and arrival

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-39 | A patient with an appointment within `CHECK_IN_WINDOW_MIN` can check in on the phone (QR poster) or the kiosk by MRN or IC, and the HIS opens the outpatient encounter automatically. | Settled by HSI (9 Dec 2026, [source](../source/hsi-self-payment-direction-2026-12-09.md)) | Pilot; **kiosk path built 10 Dec 2026** against mock HIS and iPayment | 13 |
| REQ-40 | The registration fee computed by the HIS is paid through iPayment (online banking, card, e-wallet, DuitNow QR on the kiosk); the HIS records the payment and issues the official receipt. | Settled by HSI; iPayment onboarding OQ-22 | Pilot; **kiosk path built 10 Dec 2026** against mock HIS and iPayment | 13 |
| REQ-41 | The queue number is issued only when the fee is zero or the payment is confirmed; a paid patient always receives a number and skips the registration counter. | Settled | Pilot; **kiosk path built 10 Dec 2026** against mock HIS and iPayment | 13, 02 |
| REQ-42 | Patients outside the window, without an appointment, in a category not allowed for self-service, or whose payment fails go to the registration counter as today. | Settled (categories: OQ-23) | Pilot; **kiosk path built 10 Dec 2026** against mock HIS and iPayment | 13, 10 |
| REQ-43 | On reaching a clinic or any other station, the patient scans the ticket QR (slip or phone) at the counter scanner, or staff type the ticket number, and the arrival is recorded; the call panel shows who has arrived, and a station can be set to call only arrived patients. | Settled by HOD IT (10 Dec 2026, point 6, [source](../source/hod-it-direction-2026-12-10.md)) | Pilot; **built 10 Dec 2026** (API-S22, API-A20, SCR-21) | 02, 04, 06 |

### Staff operations and displays

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-44 | Staff can put a room or counter on break ("Rehat") and resume it ("Sambung"). While on break call-next at that point is refused, the call panel says so, and the door display shows "On break · Please wait" with no number; a point cannot go on break while a patient is called or being served there (EC-35). | Default | Pilot (built 11 Dec 2026) | 01, 02, 04, 06 |
| REQ-45 | The call panel shows the patient that call-next would pick now ("Next: A0024", or none), chosen by the same rule as call-next and without changing anything. | Default | Pilot (built 11 Dec 2026) | 02, 04, 06 |
| REQ-46 | The call panel grid can be filtered to patients who have arrived at the station ("Arrived only", REQ-43). | Default | Pilot (built 11 Dec 2026) | 06 |
| REQ-47 | The counter arrival screen lists today's patients at the station (ticket, masked name, appointment time, status, arrival time or "not arrived"), arrived patients first, with arrived and not-arrived counts. | Default | Pilot (built 11 Dec 2026) | 06 |
| REQ-48 | The kiosk identify step offers an A–Z keyboard alongside the digit pad, so identifiers containing letters can be typed. | Default | Pilot (built 11 Dec 2026) | 06 |
| REQ-49 | A registration-area TV groups calls by ticket series: one column per series in the series colour with its counters, the current call and the last three calls; clinic TVs keep one column per station. | Default | Pilot (built 11 Dec 2026) | 02, 06 |

### Queue rules, alerts and reports

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-50 | Automatic no-show, per station and off by default: a called patient who is not served within `CALL_TIMEOUT_MIN` of the last call, after a set number of calls (default `MAX_CALLS`), is put back once at the end of the waiting list with the same number ("Diulang giliran") and, the next time, released as a no-show; staff can still recall the patient. | Default | Pilot (built 11 Dec 2026) | 01, 02, 04, 06 |
| REQ-51 | Late arrival, per station and off by default: a patient who checks in (or, where arrival is required, scans in at the counter) more than `LATE_ARRIVAL_MIN` after the appointment for that station keeps the category label but is ordered at standard weight from the check-in or scan time; the call panel and the tracker show "Lewat". Urgent patients and walk-ins are not affected. | Default | Pilot (built 11 Dec 2026) | 01, 02, 04, 06 |
| REQ-52 | Clinic capacity alert, per station and off by default: when the longest current wait or the number waiting reaches the station's threshold, an alert is raised to the station's staff (call panel banner) and to administrators, and cleared when the value falls below `ALERT_CLEAR_RATIO` of the threshold; raised alerts are kept as history and exported as metrics. | Default | Pilot (built 11 Dec 2026) | 01, 02, 04, 06, 09 |
| REQ-53 | Patient satisfaction report from the end-of-visit face rating (REQ-10): per station per day the number of ratings, the average, the distribution 1–5 and the response rate, with facility totals, a daily trend and a CSV download, for administrators and management. | Default | Pilot (built 11 Dec 2026) | 04, 06 |

### Reminders and voice announcements

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-54 | Day-before appointment reminder by Web Push (the one-day part of REQ-02): on the tracker the patient can ask to be reminded about future appointments on this phone, and switch it off again; the day before, at `REMINDER_HOUR` and outside `QUIET_HOURS`, every patient with a scheduled or confirmed appointment tomorrow receives one reminder naming the earliest clinic and time and the number of appointments, with the self-check-in link of the clinic's issuing location (or the patient app); never a name, MRN or diagnosis. Administrators can switch the job off per facility, run it for a date and see the outcomes. | Default | Pilot (built 11 Dec 2026) | 01, 04, 06, 07, 08 |
| REQ-55 | The waiting-area TV announces every call aloud: a chime, then BM, then EN ("Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8." / "Number C, 0, 0, 0, 2. Please go to Counter 8."), built from recorded clips with the browser voice as fallback; announcements never overlap, stale calls are skipped, a recall is said twice, the languages are chosen per TV, and the sentence being spoken is shown on screen (the audio part of REQ-14 and REQ-25). | Default | Pilot (built 11 Dec 2026) | 06, 07, 09 |

### Check-in by location and companions

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-56 | Phone check-in by location: a patient with an appointment today, who has already found it on the poster page (or holds the tracker link of today's planned visit), can check in by tapping "Daftar masuk sekarang — anda di hospital"; the phone takes one location fix on that tap and the check-in is accepted only inside the facility geofence (`GEOFENCE_RADIUS_M`, tolerance up to `GEOFENCE_MAX_ACCURACY_M`), with the same window, eligibility and payment as the poster path (REQ-05, REQ-41). The switch is per facility and off until the hospital confirms the centre; the coordinates are never stored or logged, only the outcome. Without location the existing poster path stays available and is flagged `location_unverified` ([08 §4](08-security-pdpa.md)). | Default (HSI to confirm the centre and radius, OQ-30) | Pilot (built 11 Dec 2026) | 01, 04, 06, 08 |
| REQ-57 | Companion tracking: the patient can share a read-only link to their own ticket with up to `COMPANION_MAX` companions (a family member waiting elsewhere), by QR, copy or the phone's share sheet, see the active links and revoke any of them. A companion sees the ticket, position, estimate, journey and the call, may switch on notifications on their own phone, and sees the masked name only; a companion cannot change presence, acknowledge a call, rate the visit, register reminders, share further, check in or pass the counter scan. Links expire with the visit's own link. | Default | Pilot (built 11 Dec 2026) | 01, 04, 06, 07, 08 |
| REQ-58 | Waiting-time prediction from history (AI roadmap, horizon "now"): the estimate shown to the patient is a range ("~15–25 min", median to P80) blended from today's live service times and the station's own history by weekday and hour over the last `PREDICTION_HISTORY_WEEKS` weeks, divided by the rooms open and not on break; the two sides are weighted by how many patients were served today (`PREDICTION_MIN_SAMPLES`), so a station without history gets the live estimate and a station that has not started the day gets its history ([02 §7](02-queue-algorithm.md)). Every estimate carries a source (live, history, blend) and a confidence (high, medium, low; the tracker says "Anggaran kasar" when low). Always a range, never a single promise. The profile holds aggregates only and is rebuilt nightly inside `qms-core` ([ADR-0021](../adr/0021-ai-model-hosting-and-data-minimisation.md)); administrators and management read it per station and weekday and can rebuild it. KPI: at least 70 % of calls inside the displayed range, read from `qms_prediction_abs_error_minutes`. Not yet: the one-line reason ("Monday history, 2 rooms open"), the range on the kiosk slip and the TV. | Default (AI roadmap item built ahead of the HOD IT decision; [ADR-0021](../adr/0021-ai-model-hosting-and-data-minimisation.md) stays Proposed) | Pilot (built 11 Dec 2026: tracker range, call panel chip, wait-profile page) | 01, 02, 04, 06, 09 |
| REQ-59 | No-show risk score (AI roadmap, horizon "now"): every appointment carries a score LOW / MEDIUM / HIGH derived from the patient's own attendance history, appointment lead time, slot time, weekday and reminder outcomes; it is shown on the arrivals screen (SCR-12) and chooses who receives a second day-before reminder (REQ-54). The score never changes queue order, priority or the call sequence. Features exclude name, MRN, IC and phone ([ADR-0021](../adr/0021-ai-model-hosting-and-data-minimisation.md)); off by default and switched on per station in Settings. KPI: no-show % against the first four weeks' baseline. | Proposed (AI roadmap) | Pilot candidate (≈6 man-days, change request) · decision requested 11 Dec 2026 | 02, 06, 07 |
| REQ-60 | Operations anomaly alerts (AI roadmap, horizon "now"): the admin monitor and Prometheus raise an alert when an open room with waiting patients has not called for longer than its learned or configured threshold while not on break (REQ-44), when a device misses heartbeats beyond `ONLINE_WINDOW` (REQ-36), when a kiosk reports repeated errors, or when the notification failure rate exceeds its threshold. Thresholds come from the station's own baseline where history exists and from fixed defaults otherwise. Alerts only: no automatic action on the queue. KPI: time from failure to alert ≤ 5 minutes; zero incidents first reported by the clinic. | Proposed (AI roadmap) | Pilot candidate · decision requested 11 Dec 2026 | 09, 06 |

### Lab queue (Phase 2 slice)

| Id | Requirement | Status | Delivery | Spec |
|---|---|---|---|---|
| REQ-61 | Lab (blood-draw) queue, the first slice of Phase 2: a lab order from the HIS (MSG-04 with the tests, fasting, pre-clinic and wait-for-result flags and priority) creates or updates the visit's LAB step and places it before or after the clinic according to the order and the "lab before clinic" rule ([03 §3.1](03-journey-rules.md)); lab staff call patients to the collection counters from a lab console that shows the test names (never results) and record "Sampel diambil", which completes the lab step; a clinic that waits for the result stays on hold until the HIS reports the result ready (MSG-09) and then continues under the **same ticket number**; fasting patients are drawn first until `FASTING_PRIORITY_UNTIL` ([02 §12](02-queue-algorithm.md)); the tracker tells the patient the counter, the fasting rule and when to go on to the clinic, and never shows test names or results. | Default (result signal source OQ-31) | Pilot (built 11 Dec 2026 against the mock HIS, ahead of Phase 2; gaps EC-50..EC-53) | 01, 02, 03, 04, 05, 06, 09, 10 |
| REQ-62 | Family group: one guardian registers several patients (a parent with two children) one after the other, at the kiosk ("Daftar ahli keluarga seterusnya" on the slip screen) or on the phone ("Tambah ahli keluarga" on the tracker, poster-QR flow). The later check-ins name the first member's tracker token (`group_token`) and the visits join one `visit_group` of at most `GROUP_MAX` = 4. Each member keeps their own patient record, visit, ticket (same series at the same location), HIS encounter, payment and tracker link; the group carries no personal data. The queue keeps the members adjacent (the group's earliest `joined_at` is the anchor for all of them), a room that has one member called or in service stops the other rooms from calling the siblings, and the room that finished a member within 30 minutes calls the next waiting member first unless an urgent entry heads the list ([02 §13](02-queue-algorithm.md)). The tracker shows every member's ticket and status and switches between them on one phone (API-P20 mints a token per member); the kiosk slip lists the family's numbers; the staff grid shows a family icon. A companion link never sees the group and cannot register anyone. | Default | Pilot (built 11 Dec 2026) | 01, 02, 04, 06, 10 |

Transition requirements `MG-01..MG-08` are in [12-migration-iqms.md](12-migration-iqms.md); non-functional requirements in [09-nfr-operations.md](09-nfr-operations.md).

## 6. Glossary

| English | Bahasa Melayu | Meaning here |
|---|---|---|
| Visit / Visit ID | Lawatan / ID Lawatan | One patient-day at one facility; the single queue identity (REQ-01) |
| Ticket number | Nombor giliran | `{prefix}{NNNN}` shown to the patient and on displays; one per station visit |
| Station | Stesen | A place with its own queue: lab, clinic, billing counter, pharmacy, registration |
| Service point | Kaunter / Bilik | A room or counter within a station that serves one patient at a time |
| Journey | Perjalanan | The ordered list of stations for a visit |
| Journey step | Langkah | One station in a journey, with its dependencies and status |
| Queue entry | Entri giliran | A visit's place in one station's queue; carries the ticket number |
| Call / Recall / Skip | Panggil / Panggil semula / Langkau | Staff commands on the current queue entry |
| No-show | Tidak hadir | Patient did not appear after `MAX_CALLS` calls |
| Re-queue | Diulang giliran | Called patient put back once at the end of the waiting list by the automatic no-show rule (REQ-50) |
| Companion | Peneman | A person following the patient's ticket on their own phone through a read-only link (REQ-57) |
| Geofence | Kawasan lokasi | Circle around the facility centre within which a phone may check in by location (REQ-56) |
| Late arrival | Lewat | Checked in more than `LATE_ARRIVAL_MIN` after the appointment; ordered at standard weight (REQ-51) |
| Wait profile | Profil masa menunggu | Aggregated service and wait times per station, weekday and hour behind the predicted range (REQ-58) |
| Fasting | Berpuasa | A lab order that requires the patient not to have eaten; such patients are drawn first until `FASTING_PRIORITY_UNTIL` (REQ-61) |
| Sample taken | Sampel diambil | The lab staff action that records the collection and completes the lab step (REQ-61) |
| Result ready | Keputusan sedia | The HIS signal (MSG-09) that releases a clinic waiting for the lab result (REQ-61) |
| Virtual queue | Giliran maya | Patient waits outside the area and is notified when near |
| Check-in window | Tetingkap daftar masuk | Period before the appointment during which self check-in is allowed |
| Priority lane | Lorong keutamaan | Weighted ordering for elderly, OKU and pregnant patients |
| OKU | Orang Kurang Upaya | Person with disability (priority category) |
| MRN | No. Rekod Perubatan | Medical record number from the HIS |
| MyKad | MyKad | Malaysian national identity card, read at the kiosk |
| HIS | HIS | Hospital Information System (HIS@KKM), maintained by the project team |
| Interface spec (formerly ICD) | Spesifikasi antara muka | The HIS–QMS interface specification; internal to the project team since 6 Dec 2026 |
| HIS-side outbox | Outbox HIS | A table in the HIS schema that HIS code fills in the same transaction as a change, read by `his-adapter` |
| TAT | Masa pusingan | Turnaround time (pharmacy: prescription received → medicine handed over) |
| Door-to-doctor | Pintu-ke-doktor | Check-in → entering the consultation room |
| PDPA | Akta Perlindungan Data Peribadi | Personal Data Protection Act 2010; applied as a contract baseline |
| SQS | Smart Queue | KKM's QR self check-in scenarios: poster QR, check-in window, IC search, early entry |
| Edge node | Nod pinggir | Small server in the hospital LAN relaying displays and caching audio |

## 7. Sources

Solution index, architecture summaries (EN/BM), solution whiteboard, 20-screen prototype canvases (EN/BM) and the proposal deck of 4–6 December 2026; scope confirmations from the project lead on 6 December 2026. Upstream SRS, technical architecture document and man-day sheet: see [source/README.md](../source/README.md).

---
*Requirements covered by this file: register of all REQ-01..REQ-61 (definitions).*
