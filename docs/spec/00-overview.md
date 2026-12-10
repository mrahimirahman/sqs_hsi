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
| 2 · Lab | +10 | Blood lab as a journey station with its own queue | Lab TAT visible |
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
| REQ-14 | Patient screens and voice announcements in Bahasa Melayu, English, Mandarin and Tamil. | Settled | Pilot (BM/EN in skeleton) | 06, 07 |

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
| REQ-25 | Waiting-area TV shows the number now called with room, and recent calls; numbers only; voice announcement in four languages; polling fallback when live updates drop. | Settled | Skeleton (visual), Pilot (audio) | 06, 04, 07 |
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
*Requirements covered by this file: register of all REQ-01..REQ-43 (definitions).*
