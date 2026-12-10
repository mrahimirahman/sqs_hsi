# 10 · Edge cases and open questions

**Owns:** the register of edge cases (`EC-nn`) with their decided default behaviour, and the open questions (`OQ-nn`) with an owner and the date by which an answer is needed. A *Default* stands unless the client objects during discovery; an *Open* case is blocked on its OQ.

## 1. Edge cases

| Id | Situation | Default behaviour | Status | Spec |
|---|---|---|---|---|
| EC-01 | Two appointments at the same station on the same day | One JourneyStep and one QueueEntry; both appointments become FULFILLED when the step is DONE | Default | [03 §2](03-journey-rules.md) |
| EC-02 | Walk-in with no appointment today but an HIS record | Counter creates the Visit (API-S11) with a staff-chosen first station; patient found by MRN or IC through the HIS cache; if unknown to the HIS, the patient registers in the HIS first | Default | [03 §6](03-journey-rules.md) |
| EC-03 | Patient skips the lab and goes to the clinic | DEPENDENCY blocks the clinic step; counter or clinic staff may override (lab step SKIPPED with reason, audited) | Default | [03 §3.1](03-journey-rules.md) |
| EC-04 | HIS interface down during the day | Queues continue on data already received; outbound events buffer in the outbox; monitor alert; staff add stations manually for patients whose orders did not arrive | Default | [05 §5](05-his-integration.md) |
| EC-05 | Duplicate or out-of-order HIS messages | Dedupe on control id; apply by HIS timestamp; superseded messages logged, not applied | Default | [05 §5](05-his-integration.md) |
| EC-06 | Ticket sequence passes 9999 in a day | Continue to five digits (A10000); displays sized for five digits; alert admin | Default | [02 §8](02-queue-algorithm.md) |
| EC-07 | Station closes (end of session) with patients waiting | No automatic cancellation; staff choose per entry: transfer to another station, hold for a later session today, or cancel with reason; patients notified | Default | [03 §4](03-journey-rules.md) |
| EC-08 | Transfer between stations | New entry at the target; `joined_at` preserved only within the same visit and day and when staff tick *keep position*; otherwise joins at the end | Default | [02 §6](02-queue-algorithm.md) |
| EC-09 | Re-check-in after NO_SHOW | Back to WAITING with `joined_at` = now (end of the order); facility option *keep place* off by default | Default | [02 §6](02-queue-algorithm.md) |
| EC-10 | Visit spanning midnight (late pharmacy) | Visit is bound to its `service_date`; the end-of-day sweep runs at the latest closing time of any station that day plus 1 h, not at midnight; remaining open steps → ABANDONED | Default | [01 §3.1](01-domain-model.md) |
| EC-11 | MyKad reader failure at the kiosk | Kiosk offers IC or MRN keypad, then "please go to the counter"; device heartbeat reports the fault | Default | [06 SCR-01](06-screens.md) |
| EC-12 | Prescription arrives before the clinic step is DONE, or several RDEs | Single PHARMACY step; RDEs merged; stage resets to SCREENING; the pharmacy entry is created immediately but ineligible until READY and until the clinic step is DONE | Default | [03 §3.2](03-journey-rules.md) |
| EC-13 | Patient has neither push nor a working phone | Notifications SUPPRESSED; TV and door are the channel; counter can print a ticket | Default | [07 §2](07-notifications.md) |
| EC-14 | Self check-in before the window, outside the geofence, or wrong station QR | Refused with a clear message and the opening time; counter may allow early entry | Default | [03 §5](03-journey-rules.md), [08 §4](08-security-pdpa.md) |
| EC-15 | Priority not flagged by the HIS (visibly pregnant, undocumented disability) | Counter staff set the category at check-in (API-S11); clinic staff may mark urgent; both audited | Default | [01 §2.3](01-domain-model.md) |
| EC-16 | Clock skew between kiosk, edge and core | Server time is authoritative; devices display server timestamps; NFR-18 | Default | [09](09-nfr-operations.md) |
| EC-17 | Companion acting for the patient | Counter records a companion phone for the visit; notifications go to it; no separate identity | Default | [07 §7](07-notifications.md) |
| EC-18 | Patient arrives after the appointment time | Check-in is still accepted until the station closes; appointment marked late; ordering uses `joined_at` as usual | Default | [03 §5](03-journey-rules.md) |
| EC-19 | Staff call a patient out of order (row *Call*) | Allowed for CLINIC role with a reason; audited; the entry becomes CALLED as if first | Default | [06 SCR-11](06-screens.md) |
| EC-20 | Ticket printer out of paper | Kiosk shows the number on screen and offers *Send link to phone*; heartbeat reports the fault | Default | [06 SCR-02](06-screens.md) |
| EC-21 | Same patient appears at two facilities on one day (multi-site future) | Separate Visits per facility; no cross-facility journey | Later | [01 INV-1](01-domain-model.md) |
| EC-22 | Tracker link forwarded to another person | Accepted risk of capability links: the link shows numbers and the journey only; no name on find-my-ticket; same-day expiry | Default | [08 §3](08-security-pdpa.md) |
| EC-23 | Patient took a series C number but cannot show the OKU card, pensioner card or donor book at the counter | Counter serves the patient anyway, removes the category with an audit entry; the number stays; clinic weight becomes standard. Built: API-S21 and the "No card" button in the call panel | Default | [02 §8.5](02-queue-algorithm.md) |
| EC-24 | Dental patient uses the main registration kiosk | REDIRECT rule: the kiosk shows "register at the dental counter downstairs" and issues no number | Default | [02 §8.2](02-queue-algorithm.md) |
| EC-25 | Walk-in, or appointment department not in any series list | DEFAULT rule issues series A (counters 1–4); the counter may choose another series for a walk-in | OPEN (OQ-18) | [02 §8.2](02-queue-algorithm.md) |
| EC-26 | Patient pays at iPayment but the HIS payment call (HIS-02) fails | Queue number issued anyway; payment marked RECORD_FAILED and retried every minute; alert after 3 tries; never charged twice | Default | [13 §6](13-self-payment.md) |
| EC-27 | Payment declined, cancelled, or the iPayment page left open past `PAYMENT_TIMEOUT_MIN` | Intent FAILED / CANCELLED / EXPIRED; patient may try again up to `PAYMENT_MAX_ATTEMPTS`, then goes to the counter; the open encounter stays unpaid (OQ-25) | Default | [13 §6](13-self-payment.md) |
| EC-28 | iPayment callback never arrives, or arrives twice | Server re-queries every `PAYMENT_REQUERY_SEC` while PENDING; callbacks are idempotent on the iPayment reference | Default | [13 §6](13-self-payment.md) |
| EC-29 | Encounter already open for the appointment (registered earlier at the counter) | No new encounter and no payment; the patient gets the queue number | Default | [13 §4](13-self-payment.md) |
| EC-30 | Exempt patient (fee zero per HIS) | No iPayment step; queue number straight away | Default | [13 §3](13-self-payment.md) |
| EC-31 | Appointment cancelled or rescheduled after payment | Refund through the hospital's finance process in the HIS and iPayment, outside the QMS | OPEN (OQ-25) | [13 §9](13-self-payment.md) |
| EC-32 | Patient scans the ticket QR at the wrong clinic | 409 `NOT_AT_STATION` naming where the visit is live ("Expected at Klinik Perubatan"); nothing recorded; the counter directs the patient | Default | [02 §10](02-queue-algorithm.md) |
| EC-33 | Patient scans at the clinic before the clinic step exists (registration counter first, or a lab dependency not met) | The clinic has no live entry yet: 409 names the current station (registration, lab); staff may allow early entry or check the patient in at the counter | Default | [02 §10](02-queue-algorithm.md) |
| EC-34 | The scanned code is the appointment link from the SMS (`pa_`), not a visit | 409 `NOT_CHECKED_IN`: the patient checks in at the kiosk or counter first | Default | [02 §10](02-queue-algorithm.md) |

## 2. Open questions

| Id | Question | Why it matters | Owner | Needed by | Default until answered |
|---|---|---|---|---|---|
| OQ-01 | Who builds the Vaadin 7 screens inside the HIS? | Team composition and the build schedule | — | — | **Answered 6 Dec 2026: the project team, which is the HIS vendor and holds the source.** |
| OQ-02 | Outbound to the HIS: HL7 SIU^S14 or a QMS-owned table? | Shapes outbound integration and how the HIS shows the Visit ID | — | — | **Answered by the code survey:** the HIS has no HL7 inbound path; use the `qms_visit_link` table ([05 §4](05-his-integration.md), [ADR-0017](../adr/0017-in-house-his-integration.md)) |
| OQ-03 | Does "hold virtual calls at 90 % capacity" mean deferring the call or only deferring the notification? | Changes eligibility logic and patient experience | Clinic operations, HSI | Week 6 | Defer the call |
| OQ-04 | Which SMS gateway and who bears the SMS cost? | Budget and worker implementation | HOD IT HSI | Week 6 | Gateway with HTTP API; hospital bears cost |
| OQ-05 | Ticket numbers per facility (one number all day) or per station? | Numbering, displays, patient communication | Clinic operations | Week 6 | **Answered by HSI (registration card, 8 Dec 2026):** lettered series per issuing location, chosen by department or priority group, each served by its own counters; the number issued at registration stays the Visit ID all day ([02 §8](02-queue-algorithm.md), [ADR-0018](../adr/0018-ticket-series-per-issuing-location.md)) |
| OQ-06 | Where in the HIS code is a charge posted, so the outbox can emit MSG-07? | Billing-counter step (REQ-17) | — | — | **Answered by the code survey:** `BillDetailDB.insertBillDetail`, `GenerateBilling.DoMain`, `PatientEncounterProcess.insertGetBillMaster`; payment at `BillPaymentDB.insertBillPayment` ([05 §3.2](05-his-integration.md)) |
| OQ-07 | Early-entry window for counter staff: unlimited, or at most N hours before the appointment? | Counter console behaviour | Clinic operations | Week 6 | Unlimited same day |
| OQ-08 | Are OKU and pregnancy flags recorded in the HIS, and where? | Automatic priority vs manual | — | — | **Answered by the code survey:** OKU is `persons.person_is_oku` (automatic); pregnancy exists only on `order_master.pregnant`, so pregnant is set at the counter or taken from an active order; elderly from DOB |
| OQ-09 | HIS database engine; is CDC feasible? | Inbound mechanism and fallback | HSI DBA (binlog settings only if CDC is ever needed) | Week 4 | **Answered by the code survey:** MySQL; the HIS-side outbox is the mechanism; Debezium stays a fallback needing `binlog_format=ROW` |
| OQ-10 | Exact legal and policy instruments to apply (PDPA as baseline, SPA 2/2021, KKM ICT security policy, record retention schedule) | Retention and audit settings | HSI IT, legal | Week 6 | Values in [08 §7](08-security-pdpa.md) |
| OQ-11 | Pharmacy TAT target and station wait-time targets for the dashboard | Status thresholds Normal / Near / Over target | Quality Unit | Week 6 | Pharmacy 30 min; clinics 45 min median |
| OQ-12 | Pilot station list and their HIS codes | Seed configuration | HSI IT | Week 4 | Canonical dataset stations |
| OQ-13 | Reuse of iQMS TVs and ticket printers: models, connectivity, browser capability | Display app targets, printer integration | HSI IT | Week 3 | Chromium-capable TVs; ESC/POS printers |
| OQ-14 | Production hosting: MyGovCloud or HSI's own servers? | Network design, backups, gateway, deployment jobs | HOD IT HSI with the project team | Week 14 (before UAT in the target environment) | Design for both; dev and UAT on project infrastructure |
| OQ-15 | Change window and approval path for deploying HIS changes (new screens, outbox table) at HSI | Build and go-live scheduling | HOD IT HSI | Week 6 | Monthly HIS release window after 18:00; hotfix path for defects |
| OQ-16 | Dispensing completion lives in the external PHIS, not the HIS. Does the QMS need a "medicine ready" or "dispensed" signal from PHIS, or is the pharmacist's action in the QMS console (REQ-23) sufficient for the pilot? | Pharmacy stage automation; TAT accuracy | Project team, pharmacy lead | Week 4 | Pharmacist marks Ready in the QMS console; PHIS feed deferred |
| OQ-17 | Relay the `his_qms_mirth` outbox with the adapter's own poller, or with a Mirth Connect channel like the other `*_mirth` tables? Which Mirth version and licence does HSI run? | Operations ownership; Mirth 4.6+ is commercial | Project team, HSI IT | Week 4 | Adapter poller (no Mirth dependency) |
| OQ-18 | Which series does a patient take when today's appointments fall in both A and B departments, and which series do walk-ins take? | Series selection at the kiosk | HSI registration unit | Week 6 | Series of the earliest appointment; walk-ins take A |
| OQ-19 | Does the registration number stay the patient's number in clinics and pharmacy (one number all day), as REQ-01 intends? | Clinic displays and calls | HSI registration unit, clinic sisters | Week 6 | Yes, the number stays |
| OQ-20 | Do pensioners and blood donors also get priority weight in clinics and pharmacy, or only the priority counters at registration? Is pregnancy a registration priority? | Category weights | HOD IT HSI, clinic operations | Week 6 | Registration counters only for pensioners and donors; pregnant not a registration series |
| OQ-21 | Map every department named on the registration card to HIS clinic or location codes; confirm digit count per series | Series rules seed | HSI liaison officer, project team | Week 4 | Mapping drafted from the HIS reference tables, confirmed by HSI |
| OQ-22 | Is HSI's HIS registered with iPayment for system integration (agency code, API or redirect specification, sandbox, callback format), and how long does JANM onboarding take? | REQ-40 build and go-live date | HOD IT HSI, HSI finance unit, JANM | Week 2 | Start the application in week 1; build against the specification once received |
| OQ-23 | Which payment categories may self-pay (citizens standard fee, civil servants, pensioners, foreigners, GL, FPP)? | Eligibility rules (13 §4) | HSI finance unit, registration unit | Week 4 | Citizens with the standard fee and exempt patients only |
| OQ-24 | Does iPayment issue its own e-receipt to the patient, or only the HIS receipt? Is a printed slip needed at the kiosk? | Receipt handling | HSI finance unit | Week 4 | HIS receipt number on the phone and the kiosk slip |
| OQ-25 | When payment is abandoned: cancel the unpaid encounter (HIS-03) or keep it for payment at the counter? How are refunds handled? | Failure handling, finance process | HSI finance unit, registration unit | Week 6 | Keep the encounter; pay at the counter; refunds by the finance unit |
| OQ-26 | Is the fee charged at registration for every specialist clinic appointment, or also at later stations (lab, pharmacy)? | Scope of self-payment | HSI finance unit | Week 4 | Registration fee only |
| OQ-27 | Does self-check-in apply to all pilot clinics from go-live, or to a subset first? | Rollout plan | HOD IT HSI | Week 8 | Switched on per issuing location after one clinic proves it |

---
*Requirements covered: register for EC-01..EC-22 and OQ-01..OQ-13; no new REQs.*
