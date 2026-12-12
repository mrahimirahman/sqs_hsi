# 01 · Domain model

**Owns:** entities, attributes, relationships, state machines and invariants. Other files reference the names defined here. Ordering rules are in [02-queue-algorithm.md](02-queue-algorithm.md); journey rules in [03-journey-rules.md](03-journey-rules.md).

## 1. Entity overview

```mermaid
erDiagram
  Facility ||--o{ Station : has
  Station ||--o{ ServicePoint : has
  Station ||--o{ StationAlert : raises
  Station ||--o{ StationWaitProfile : aggregates
  Patient ||--o{ Appointment : has
  Patient ||--o{ HisOrder : has
  HisOrder |o--o| LabOrder : detailed_by
  LabOrder ||--o{ LabOrderTest : lists
  Patient ||--o{ Visit : has
  Facility ||--o{ Visit : hosts
  Visit ||--|{ JourneyStep : consists_of
  Appointment |o--o| JourneyStep : fulfilled_by
  JourneyStep |o--o| QueueEntry : queued_as
  Station ||--o{ QueueEntry : queues
  ServicePoint |o--o{ QueueEntry : serves
  QueueEntry ||--o{ CallEvent : logs
  Visit ||--o{ PatientToken : accessed_by
  Visit ||--o{ Notification : triggers
  Visit ||--o{ PushSubscription : subscribes
  PatientToken |o--o{ PushSubscription : companion_of
  Facility ||--o{ LocationCheck : records
  Visit |o--o{ LocationCheck : verified_by
  Patient ||--o{ PatientPushSubscription : subscribes
  Patient ||--o{ ReminderSent : reminded_by
  ReminderSent ||--o{ Notification : logs
  Facility ||--o{ TicketSequence : numbers
  Facility ||--o{ IssuingLocation : has
  IssuingLocation ||--o{ TicketSeries : issues
  TicketSeries ||--o{ TicketSeriesRule : selects
  Facility ||--o{ SequencingRule : configures
  Facility ||--o{ PriorityCategory : configures
  Facility ||--o{ Device : registers
```

## 2. Entities

Attribute types are indicative. `enc` = encrypted at rest and shown only to staff; `hash` = one-way hash, raw value never stored.

### 2.1 Configuration

| Entity | Key attributes | Notes |
|---|---|---|
| **Facility** | `code` (e.g. HSI), `name_en`, `name_bm`, `timezone` (Asia/Kuala_Lumpur), `geofence_lat`, `geofence_lng` (the centre), `geofence_radius_m` (default `GEOFENCE_RADIUS_M`), `geofence_enabled` (bool, default false; migration V13), `ticket_scope` (FACILITY), `reminders_enabled` (bool, default true; migration V12) | One per hospital or health clinic (REQ-12). `reminders_enabled` switches the day-before reminder job on or off (REQ-54, [07 §8](07-notifications.md)). `geofence_enabled` switches phone check-in by location on or off (REQ-56, API-A24); it can be on only when the centre is set. HSI's centre is seeded as 1.5338, 103.7928 by V13 (approximate, taken from a map; V2 had seeded 1.5083, 103.7986), to be confirmed by HSI before the switch is turned on (OQ-30). |
| **Station** | `facility`, `his_code`, `type` ∈ {LAB, CLINIC, BILLING, PHARMACY, REGISTRATION}, `name_en`, `name_bm`, `department`, `operating_hours[]`, `waiting_capacity`, `status` ∈ {OPEN, PAUSED, CLOSED}, `check_in_window_min` (default `CHECK_IN_WINDOW_MIN`), `default_service_min`, `poster_qr_secret`, `arrival_required` (bool, default false: call only patients scanned in at the counter, REQ-43); queue rules (migration V10): `auto_no_show_enabled` (bool, default false), `auto_no_show_after_calls` (1–10, none = `MAX_CALLS`), `auto_requeue_once` (bool, default true), `late_arrival_min` (1–480, none = off; the station's `LATE_ARRIVAL_MIN`); capacity alerts (migration V11): `wait_alert_minutes`, `queue_length_alert` (none = off) | REQ-28; queue rules REQ-50, REQ-51 ([02 §6.1, §6.2](02-queue-algorithm.md)); alerts REQ-52 ([02 §11](02-queue-algorithm.md)). `his_code` maps HIS appointment/order codes to stations ([05](05-his-integration.md)). |
| **ServicePoint** | `station`, `label` ("Room 3", "Counter 2"), `kind` ∈ {ROOM, COUNTER}, `status` ∈ {OPEN, CLOSED}, `current_staff_id`, `current_entry`, `series[]` (empty = any), `paused_at`, `paused_by`, `pause_reason` (on break, "Rehat"; migration V9) | One patient at a time. A counter with series assigned calls only those series ([02 §8.4](02-queue-algorithm.md)). A break is separate from `status` and from the station's PAUSED: the point stays OPEN, but while `paused_at` is set call-next there is refused, and a point with a CALLED or SERVING entry cannot go on break (REQ-44, [02 §6](02-queue-algorithm.md)). |
| **SequencingRule** | `facility`, `type` ∈ {DEPENDENCY, LAST, CONDITIONAL, LOAD_BALANCE, VIRTUAL_QUEUE}, `config` (JSON per type, see [03](03-journey-rules.md)), `priority` (evaluation order), `active`, `note` | REQ-15. |
| **PriorityCategory** | `facility`, `code` ∈ {STANDARD, ELDERLY, OKU, PENSIONER, BLOOD_DONOR, PREGNANT, URGENT}, `weight`, `source` ∈ {DEFAULT, HIS_AGE, HIS_FLAG, HIS_ENTITLEMENT, COUNTER_CARD, CLINICAL}, `min_age` (ELDERLY: 60), `citizen_only` (ELDERLY: true), `active` | REQ-18. The weight orders clinics and pharmacy; the series at registration is chosen by TicketSeriesRule ([02 §8.5](02-queue-algorithm.md)). Weights default `WEIGHT_STANDARD`, `WEIGHT_PRIORITY`. |
| **IssuingLocation** | `facility`, `code` (e.g. REG-MAIN), `name_bm`, `name_en`, `own_numbering` (bool), devices (kiosks, TVs) | A place that issues numbers (REQ-38, [02 §8.1](02-queue-algorithm.md)). |
| **TicketSeries** | `location`, `code` (one letter, unique per facility), `name_bm`, `name_en`, `digits` (4), `ordering` ∈ {WEIGHTED, FIFO}, `active` | Served by the service points that list it ([ADR-0018](../adr/0018-ticket-series-per-issuing-location.md)). |
| **TicketSeriesRule** | `series`, `kind` ∈ {CATEGORY, DEPARTMENT, REDIRECT, DEFAULT}, `values[]` (category codes or HIS department codes), `rank`, `message_bm`, `message_en` (REDIRECT) | Evaluated in rank order at issue; first match wins ([02 §8.2](02-queue-algorithm.md)). |
| **Device** | `facility`, `kind` ∈ {KIOSK, TV, DOOR, EDGE}, `label`, `stations[]` or `service_point`, `api_key_hash`, `allowed_ip`, `last_seen_at`, `status` | REQ-25–27; per-device keys ([08](08-security-pdpa.md)). |
| **MessageTemplate**, **NotificationSchedule**, **Channel** | see [07-notifications.md](07-notifications.md) | REQ-29. |

### 2.2 Patient and appointment (from HIS)

| Entity | Key attributes | Notes |
|---|---|---|
| **Patient** | `mrn` (unique per facility), `ic_hash`, `name_enc`, `dob`, `sex`, `phone_enc`, `priority_flags` ⊆ {ELDERLY, OKU, PENSIONER, BLOOD_DONOR, PREGNANT}, `source_message_id`, `updated_at` | From the HIS `persons` / `patients` rows via MSG-01. `ELDERLY` derived at check-in from `dob` (60+), citizenship (`nation_code` MYS) and not being a pensioner, as the HIS rule `CheckWargaEmas` does; `OKU` from the HIS `person_is_oku` flag; `PENSIONER` from the HIS `occupation_code` (pension code); `BLOOD_DONOR` declared at the kiosk and verified at the counter; `PREGNANT` from an active order's pregnancy flag or set at the counter (REQ-18, OQ-08). Raw IC never stored (REQ-37). |
| **Appointment** | `his_appt_id` (unique), `patient`, `station` (via `his_code`), `scheduled_at`, `status` (§3.3), `confirmation` ∈ {NONE, CONFIRMED, RESCHEDULE_REQUESTED}, `superseded_by`, `source_message_id` | From SIU. Many appointments on one day become one Visit. |
| **HisOrder** | `his_order_id`, `patient`, `kind` ∈ {LAB, PRESCRIPTION, CHARGE}, `station`, `items_count`, `status`, `service_date`, `source_message_id` | From ORM / RDE / charge feed. Drives journey steps (REQ-16, REQ-17, REQ-61). |
| **LabOrder** | same `id` as its HisOrder (kind LAB; migration V16), `fasting` (bool), `pre_clinic` (bool or not stated: true = ordered in advance, lab before the clinic; false = after), `wait_for_result` (bool, default = `pre_clinic`: the clinic waits for MSG-09), `priority` ∈ {ROUTINE, URGENT}, `his_appt_id`, `placement` ∈ {BEFORE_CLINIC, AFTER_CLINIC} (decided once by the journey engine, [03 §3.1](03-journey-rules.md)), `collected_at`, `collected_by`, `result_ready_at` | What the lab queue needs on top of the order (REQ-61, MSG-04, MSG-09). Carries no result values. `collected_at` is set by "Sampel diambil" or by whatever completes the lab entry ([02 §12](02-queue-algorithm.md)); `result_ready_at` by MSG-09. |
| **LabOrderTest** | `lab_order`, `seq`, `code`, `name` | The tests of an order in HIS order (e.g. FBC "Full blood count"): code and display name only, never values or results; shown to lab staff, never to the patient (REQ-61). |

### 2.3 Visit and queue (owned by QMS)

| Entity | Key attributes | Notes |
|---|---|---|
| **Visit** | `id` (Visit ID, shown as the first ticket number), `patient`, `facility`, `service_date`, `status` (§3.1), `check_in_channel` ∈ {KIOSK, COUNTER, SELF_QR}, `priority_category`, `urgent` (bool), `companion_phone_enc`, `opened_at`, `closed_at`, `feedback_score`, `group` (REQ-62, optional, fixed once set) | REQ-01. Exactly one non-terminal Visit per `(patient, facility, service_date)`. |
| **VisitGroup** | `id`, `facility`, `service_date`, `channel` ∈ {KIOSK, SELF_QR, COUNTER}, `created_at` | REQ-62 (migration V17). Links the visits one guardian registered together; carries no patient data. Created when the second member joins; at most `GROUP_MAX` (4) visits; rules in [02 §13](02-queue-algorithm.md). |
| **JourneyStep** | `visit`, `station`, `seq`, `origin` ∈ {APPOINTMENT, RULE, HIS_ORDER, STAFF}, `appointment`, `his_order`, `status` ∈ {PLANNED, READY, ACTIVE, DONE, SKIPPED, CANCELLED}, `depends_on[]` (step ids), `allow_early_by` (staff id) | One per station per visit. `READY` = dependencies met and station open; `ACTIVE` = patient is queued or being served there. |
| **QueueEntry** | `visit`, `step`, `station`, `ticket_number` (e.g. A1024), `series`, `weight`, `presence` ∈ {PHYSICAL, VIRTUAL}, `status` (§3.2), `joined_at`, `call_count`, `last_called_at`, `service_point`, `pharmacy_stage` ∈ {SCREENING, PREPARATION, READY, DISPENSED} (PHARMACY only), `held` (bool), `arrived_at` (first seen at the station: counter scan, or implied by serving, REQ-43), `requeue_count` (times put back by the automatic no-show rule, default 0, REQ-50), `late_min` (minutes late against the step's appointment, none = on time, REQ-51), `predicted_wait_min` (the estimate shown when the entry joined, for the accuracy metric; migration V15, REQ-58), `served_start`, `served_end`, `transferred_to` | The queue line itself. One per JourneyStep. `late` in views = `late_min` set. |
| **TicketSequence** | `facility`, `service_date`, `series`, `last_no` | Row-locked allocation (REQ-19, [02 §8](02-queue-algorithm.md)). |
| **CallEvent** | `entry`, `type` ∈ {CALL, RECALL, SKIP, NO_SHOW, SERVE_START, SERVE_END, TRANSFER, HOLD, RELEASE, REINSTATE}, `staff_id`, `service_point`, `at`, `note` | Append-only; source for KPIs. |
| **PatientToken** | `id` (public id, migration V14), `token_hash`, `scope` ∈ {VISIT, APPOINTMENT, COMPANION}, `visit` or `appointment`, `issued_via` ∈ {KIOSK, SMS, COUNTER, SELF_QR, LOOKUP}, `expires_at` (= `TOKEN_EXPIRY`), `revoked`, `revoked_at` (V14) | REQ-13. A COMPANION token (REQ-57) is a read-only link to a visit, created by the patient with the visit token (API-P19): prefix `pc_`, its `expires_at` copied from the visit token, at most `COMPANION_MAX` unrevoked per visit; `revoked_at` is set when the patient revokes it. The `id` lets the patient list and revoke a link without ever seeing its hash. Index on `(visit, scope)`. Rules in [08 §3](08-security-pdpa.md). |
| **PushSubscription** | `visit`, `endpoint`, `p256dh`, `auth`, `user_agent`, `companion_token` (V14; set when registered with a companion link), `created_at`, `expires_at` | REQ-36. At most 5 per visit, the companions' phones included (REQ-57). Deleted with the visit's retention window, and at once when its companion link is revoked. |
| **PatientPushSubscription** | `patient`, `endpoint`, `p256dh`, `auth`, `language`, `user_agent`, `failures`, `created_at`, `last_used_at` | Patient-level Web Push subscription for appointment reminders (REQ-54, migration V12), registered from the tracker with the visit token (API-P17) so a reminder can reach the phone before the next visit exists. One row per `(patient, endpoint)`: one phone may serve several patients (a parent's phone). At most 5 per patient. Deleted when the push service answers GONE or after five FAILED in a row; `last_used_at` set on SENT; purged when unused per [08 §7](08-security-pdpa.md). The browser never sees the patient id. |
| **ReminderSent** | `facility`, `patient`, `service_date`, `kind` (APPOINTMENT_REMINDER), `appointment` (earliest of the day), `visit` (PLANNED visit, if any), `station` (clinic), `scheduled_at` (appointment time), `appointment_count`, `location_code` (issuing location of the link), `link_kind` ∈ {DAFTAR, LANDING}, `subscriptions` (count when sent), `triggered_by` ∈ {SCHEDULE, ADMIN}, `created_at` | One reminder per `(patient, service_date, kind)`: the idempotency key of the daily job ([07 §8](07-notifications.md), migration V12). Carries no name, MRN or phone. |
| **Notification** | `visit` or `appointment` (since V12 `visit` may be empty and `reminder` set: delivery outcomes of a ReminderSent), `kind` ∈ {REMINDER_3D, REMINDER_1D, FIVE_LEFT, CALLED, RECALLED, RESCHEDULE_ACK, VISIT_DONE, APPOINTMENT_REMINDER (the built form of REMINDER_1D, REQ-54)}, `channel` ∈ {PUSH, SMS, WHATSAPP}, `status` (§3.4), `scheduled_at`, `sent_at`, `delivered_at`, `provider_ref`, `fallback_of`, `language` | [07](07-notifications.md). |
| **LocationCheck** | `facility`, `visit` (the PLANNED or new visit, if any), `appointment` (when checked in from a lookup), `outcome` ∈ {VERIFIED, OUTSIDE_GEOFENCE, LOW_ACCURACY}, `distance_bucket` (100 m bands to 1 km, then 1–5 km and 5 km+), `accuracy_m` (as reported by the browser, rounded up to 10 m), `created_at` | One row per phone check-in attempt by location (REQ-56, migration V13, API-P18). Holds **no coordinates**: the latitude and longitude are used in memory for the distance and then discarded ([08 §5](08-security-pdpa.md)). Retention proposed 90 days (OQ-30). |
| **Feedback** | `visit`, `score` 1–5, `comment` (optional, no PII), `at` | REQ-10. |

### 2.4 Integration and platform

| Entity | Key attributes | Notes |
|---|---|---|
| **IntegrationMessage** | `direction` ∈ {IN, OUT}, `msg_type` (SIU^S12…), `control_id` (unique per direction), `received_at`, `payload_ref`, `status` ∈ {RECEIVED, APPLIED, FAILED, DEAD_LETTER, SENT, ACKED}, `retries`, `error`, `reference_text` | REQ-30; [05](05-his-integration.md). |
| **OutboxEvent** | `seq` (monotonic, = SSE `id`), `aggregate_type`, `aggregate_id`, `event_type` (EV-/MSG- names), `payload`, `created_at`, `published_at` | Single event source for SSE, HIS outbound and notifications ([ADR-0005](../adr/0005-transactional-outbox-single-event-source.md)). |
| **AuditLog** | `at`, `actor_type` ∈ {STAFF, DEVICE, PATIENT_TOKEN, SYSTEM, HIS}, `actor_id`, `action`, `target_type`, `target_id`, `before`, `after`, `request_id` | Written in the same transaction as every staff command (REQ-24). |
| **StationAlert** | `facility`, `station`, `kind` ∈ {WAIT, QUEUE_LENGTH}, `value` (when raised: minutes or entries), `peak_value`, `threshold` (in force when raised), `raised_at`, `cleared_at`, `cleared_value` | Capacity alert (REQ-52, migration V11, [02 §11](02-queue-algorithm.md)); at most one active (`cleared_at` empty) per station and kind; kept as history. |
| **KpiSnapshot** | `facility`, `station`, `period_start`, `period_end`, `metric`, `value_p50`, `value_p90`, `count` | Materialised for dashboards and reports (REQ-31, REQ-32). |
| **StationWaitProfile** | `station`, `dow` (ISO 1 = Monday .. 7 = Sunday), `hour` (local 0..23), `samples`, `days`, `service_median_min`, `service_p80_min`, `wait_samples`, `wait_median_min`, `wait_p80_min`, `throughput_per_hour`, `open_points`, `window_from`, `window_to`, `built_at`; key `(station, dow, hour)` | Historical wait profile behind the prediction (REQ-58, migration V15, [02 §7.1](02-queue-algorithm.md)): aggregates over the last `PREDICTION_HISTORY_WEEKS` weeks only, no visit, entry or patient reference. Rebuilt nightly and by API-A26; read by API-A25. |

## 3. State machines

Transition tables are authoritative; diagrams are illustrative.

### 3.1 Visit

```mermaid
stateDiagram-v2
  [*] --> PLANNED : appointment(s) for service_date
  PLANNED --> CHECKED_IN : check-in (kiosk/counter/self QR)
  CHECKED_IN --> IN_PROGRESS : first QueueEntry CALLED
  IN_PROGRESS --> COMPLETED : all steps DONE or SKIPPED
  CHECKED_IN --> ABANDONED : end-of-day sweep
  IN_PROGRESS --> ABANDONED : end-of-day sweep
  PLANNED --> CANCELLED : all appointments cancelled
  CHECKED_IN --> CANCELLED : staff cancel
  IN_PROGRESS --> CANCELLED : staff cancel
```

| From | Trigger | Guard | To | Effects |
|---|---|---|---|---|
| — | first appointment for `(patient, facility, service_date)` received | none | PLANNED | Visit row exists before check-in so *My appointments* and reminders can reference it (REQ-06, REQ-02). Walk-ins skip this and are created CHECKED_IN. |
| PLANNED | check-in | within check-in window or `allow_early_by` set, or walk-in | CHECKED_IN | Journey built ([03](03-journey-rules.md)), first entries created, ticket issued, token issued, `MSG` visit.checked_in. |
| CHECKED_IN | first QueueEntry → CALLED | — | IN_PROGRESS | Door-to-doctor timer starts at check-in, not here. |
| IN_PROGRESS | last JourneyStep DONE or SKIPPED | no PLANNED/READY/ACTIVE steps remain | COMPLETED | `closed_at`; VISIT_DONE notification; SIU^S14 summary. |
| CHECKED_IN, IN_PROGRESS | end-of-day sweep at facility midnight | open steps remain | ABANDONED | Entries CANCELLED; token revoked (EC-10). |
| any non-terminal | staff cancel or all appointments CANCELLED | — | CANCELLED | Entries CANCELLED; notifications CANCELLED. |

Terminal states: COMPLETED, ABANDONED, CANCELLED. A terminal Visit revokes its tokens.

### 3.2 QueueEntry

```mermaid
stateDiagram-v2
  [*] --> WAITING : step READY, station OPEN
  WAITING --> CALLED : call-next
  CALLED --> CALLED : recall (call_count < MAX_CALLS)
  CALLED --> SKIPPED : skip
  SKIPPED --> CALLED : recall
  CALLED --> NO_SHOW : no-show (call_count >= MAX_CALLS, staff, or automatic rule)
  CALLED --> WAITING : automatic re-queue (once)
  SKIPPED --> NO_SHOW : no-show
  NO_SHOW --> CALLED : staff recall (reinstate)
  NO_SHOW --> WAITING : patient re-check-in
  CALLED --> SERVING : serve-start
  SERVING --> DONE : serve-complete
  WAITING --> TRANSFERRED : transfer
  CALLED --> TRANSFERRED : transfer
  WAITING --> CANCELLED : visit cancelled / station closed
  CALLED --> CANCELLED : visit cancelled
```

| From | Trigger | Guard | To | Effects |
|---|---|---|---|---|
| — | JourneyStep becomes READY | station OPEN | WAITING | Ticket allocated in the same transaction (reuses the visit's number when `ticket_scope` = FACILITY, see [02 §8](02-queue-algorithm.md)); `joined_at` = now; late-arrival rule applied (`late_min`, standard weight, [02 §6.2](02-queue-algorithm.md)); EV queue.updated. |
| WAITING | staff call-next | entry is first in order ([02 §3](02-queue-algorithm.md)) | CALLED | `call_count` = 1, `last_called_at`, `service_point` set; CallEvent CALL; EV entry.called, display.announce; Notification CALLED. |
| CALLED | staff recall | `call_count` < `MAX_CALLS` | CALLED | `call_count` + 1; CallEvent RECALL; EV entry.recalled; Notification RECALLED. |
| CALLED | staff skip | — | SKIPPED | Counts as a call attempt; CallEvent SKIP; service point freed; display moves on. |
| CALLED, SKIPPED | staff no-show, or recall attempted when `call_count` ≥ `MAX_CALLS` | — | NO_SHOW | `held` = true; CallEvent NO_SHOW; EV entry.no_show; removed from displays; Appointment stays CHECKED_IN. |
| CALLED | automatic no-show sweep, first time ([02 §6.1](02-queue-algorithm.md)) | station rule on, `auto_requeue_once`, `requeue_count` = 0, called ≥ `auto_no_show_after_calls` times, `CALL_TIMEOUT_MIN` since the last call | WAITING | Same ticket; `joined_at` = now (end of the order); `call_count` = 0; `requeue_count` + 1; service point freed; CallEvent SKIP (`AUTO_REQUEUE`); EV queue.updated; audit actor SYSTEM (REQ-50). |
| CALLED | automatic no-show sweep, later time or re-queue off | as above, without the re-queue guard | NO_SHOW | As staff no-show; CallEvent NO_SHOW (`AUTO`); EV entry.no_show; audit actor SYSTEM. |
| SKIPPED, NO_SHOW | staff recall | same service day | CALLED | CallEvent REINSTATE then CALL; `call_count` continues. |
| NO_SHOW | patient re-check-in (kiosk/counter/self QR) | same service day | WAITING | `joined_at` = now (loses place; EC-09); `call_count` = 0. |
| CALLED | staff serve-start (rooms may do this implicitly on call) | — | SERVING | `served_start`; CallEvent SERVE_START. |
| SERVING | staff serve-complete | — | DONE | `served_end`; CallEvent SERVE_END; step DONE; next step(s) evaluated → READY; MSG visit.step_completed → SIU^S14; EV entry.done. |
| WAITING, CALLED | staff transfer to station T | T OPEN | TRANSFERRED | New entry at T (EC-08); CallEvent TRANSFER. |
| WAITING, CALLED, SKIPPED, NO_SHOW | Visit CANCELLED or ABANDONED, or station CLOSED with EC-07 choice "cancel" | — | CANCELLED | CallEvent none; EV queue.updated. |

Pharmacy entries additionally carry `pharmacy_stage`: SCREENING → PREPARATION → READY → (CALLED → SERVING → DONE sets DISPENSED). A pharmacy entry is **not eligible** for call-next until `pharmacy_stage` = READY (REQ-16). `WAITING` is the entry status throughout the first three stages.

### 3.3 Appointment (mirrors HIS, with QMS additions)

| From | Trigger | To |
|---|---|---|
| — | SIU^S12 new appointment | SCHEDULED |
| SCHEDULED | patient confirms (REQ-02) | CONFIRMED |
| SCHEDULED, CONFIRMED | patient requests new date | RESCHEDULE_REQUESTED (HIS staff act in HIS) |
| SCHEDULED, CONFIRMED, RESCHEDULE_REQUESTED | Visit check-in covers this appointment | CHECKED_IN |
| CHECKED_IN | matching JourneyStep DONE | FULFILLED |
| SCHEDULED, CONFIRMED | end of service day without check-in | NO_SHOW |
| any | SIU^S13 reschedule (new `his_appt_id` or new time) | RESCHEDULED (superseded) |
| any | SIU^S15 cancel | CANCELLED |

### 3.4 Notification

| From | Trigger | To |
|---|---|---|
| — | schedule rule fires ([07](07-notifications.md)) | SCHEDULED |
| SCHEDULED | due and channel available | QUEUED |
| QUEUED | provider accepted | SENT |
| SENT | delivery receipt | DELIVERED |
| SENT | no receipt within `SMS_FALLBACK_SEC` (PUSH only) or provider error | FAILED → creates SMS Notification with `fallback_of` |
| SCHEDULED, QUEUED | Visit terminal, or entry no longer eligible | CANCELLED |
| SCHEDULED | no channel (no phone, no subscription) or held virtual entry | SUPPRESSED (FIVE_LEFT re-evaluated on release) |

## 4. Invariants

| # | Invariant | Enforced by |
|---|---|---|
| INV-1 | At most one Visit in a non-terminal state per `(patient, facility, service_date)`. | Partial unique index. Second check-in → HTTP 409 with the existing token (REQ-01). |
| INV-2 | Exactly one QueueEntry per JourneyStep; at most one non-terminal entry per `(visit, station)`. | Unique indexes. |
| INV-3 | `ticket_number` unique per `(facility, service_date, series)`; allocated in the same transaction as the entry. | TicketSequence row lock ([02 §8](02-queue-algorithm.md)). |
| INV-4 | A PHARMACY step is created only from a HIS prescription order or a staff *add station*; it is always the last step. | Journey engine rule LAST ([03](03-journey-rules.md)). |
| INV-5 | A BILLING step exists only if a HIS charge order exists; it sits after the last CLINIC step and before PHARMACY. | Rule CONDITIONAL. |
| INV-6 | `series` and `weight` are fixed when the entry is created: the series by the location's rules ([02 §8.2](02-queue-algorithm.md)), the weight by the visit's category. Marking urgent later sets `visit.urgent` and re-orders without renumbering; removing an unproven category changes future weights only (EC-23); a late arrival takes the standard weight, decided at creation or, at `arrival_required` stations, at the counter scan (REQ-51); the one weight that follows the clock is a fasting patient's lab entry, `WEIGHT_PRIORITY` until `FASTING_PRIORITY_UNTIL` ([02 §12](02-queue-algorithm.md), REQ-61). | Entry creation; [02 §3](02-queue-algorithm.md); [ADR-0011](../adr/0011-prefix-fixed-at-creation.md), [ADR-0018](../adr/0018-ticket-series-per-issuing-location.md). |
| INV-7 | Every PatientToken expires at `TOKEN_EXPIRY` of its `service_date` in the facility timezone; a terminal Visit revokes its tokens. | Token issuance; sweep. |
| INV-8 | The QMS never writes to HIS tables; HIS receives only SIU^S14 messages. | [ADR-0010](../adr/0010-queue-numbers-in-qms-his-holds-visit-id.md). |
| INV-9 | Payloads for TV, door and `GET /public/tickets` contain ticket number, station and service point only; never a name, MRN or IC. | Display projections ([08](08-security-pdpa.md)). |
| INV-10 | Every staff command writes an AuditLog row in the same transaction. | Command handler. |
| INV-11 | OutboxEvent `seq` is strictly increasing per facility and is the SSE `id`; consumers replay from `Last-Event-ID`. | Outbox relay ([ADR-0005](../adr/0005-transactional-outbox-single-event-source.md)). |
| INV-12 | A JourneyStep may become READY only when every `depends_on` step is DONE or SKIPPED and its station is OPEN. | Journey engine. |

## 5. Derived values

| Value | Definition | Used by |
|---|---|---|
| Door-to-doctor | `Visit.opened_at` → first `SERVE_START` at a CLINIC station | REQ-31 |
| Wait time (station) | `QueueEntry.joined_at` → first `CALL` | REQ-31, estimates |
| Pharmacy TAT | RDE received → `SERVE_END` at PHARMACY | REQ-23, REQ-31 |
| Total time in hospital | `Visit.opened_at` → `closed_at` | REQ-10 |
| No-show rate | Appointments NO_SHOW ÷ appointments due, per clinic per day | REQ-31 |
| Occupancy | PHYSICAL entries in WAITING or CALLED at a station ÷ `waiting_capacity` | [02 §4](02-queue-algorithm.md) |
| Prediction error | \|`QueueEntry.predicted_wait_min` − (`joined_at` → first `CALL`)\| at the first call, pharmacy excluded | `qms_prediction_abs_error_minutes` ([02 §7.1](02-queue-algorithm.md), [09 §4](09-nfr-operations.md)) |
| Lab collection | `LabOrder.collected_at` − `QueueEntry.joined_at` at the LAB station; lab TAT = `collected_at` → `result_ready_at` | REQ-61 (TAT not yet on the dashboard) |

## 6. Identifiers shown to people

- **Visit ID** is shown as the patient's first ticket number of the day (e.g. A1024) so there is one number to remember; internally the Visit has its own UUID and later entries may carry the same number when `ticket_scope` = FACILITY ([02 §8](02-queue-algorithm.md), OQ-05).
- **MRN** appears only on staff screens. **IC** is never displayed in full; self check-in echoes a masked name (REQ-05).

## 7. Canonical sample dataset

All documents, fixtures and future prototypes use this dataset so that examples agree (replaces the inconsistent samples on the prototype canvases). Names are fictional. Snapshot time **09:41, Monday 8 December 2026**, facility HSI.

**Stations** (all OPEN): LAB-01 Blood lab (6 counters, 07:30–16:30, cap 60) · CLN-ORT Orthopaedic clinic (Rooms 1–5, 08:00–13:00, cap 45) · CLN-MED Medical clinic (8 rooms, 08:00–16:00, cap 70) · CLN-EYE Eye clinic (4 rooms, cap 30) · CLN-OG O&G clinic (4 rooms, cap 30) · BIL-01 Billing counter (3 counters, 08:00–16:30, cap 40) · PHM-OP Outpatient pharmacy (Counters C1–C4, 08:00–17:00, cap 80) · REG-01 Registration, issuing location REG-MAIN (Counters 1–10: series A at 1–4, B at 5–7, C at 8–10, [02 §8.6](02-queue-algorithm.md)).

| MRN | Patient | Age/Sex | Category | Ticket | Journey (✓ done, ● current, ○ next) | State at 09:41 |
|---|---|---|---|---|---|---|
| HSI10255 | NUR AINA BINTI KAMAL | 34 F | Standard | **A1024** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | WAITING at CLN-ORT, 7 ahead, est. ~25 min |
| HSI10241 | AHMAD SABRI BIN YUSOF | 68 M | Elderly (P) | **P0024** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | WAITING at CLN-ORT, next to be called |
| HSI10266 | KHAIRUL ANUAR BIN HASSAN | 38 M | Standard | **A1031** | ✓ LAB-01 · ● CLN-ORT · ○ PHM-OP | CALLED 09:41 to Room 3 |
| HSI10262 | LIM WEI JIAN | 45 M | Standard | **A1033** | ● LAB-01 · ○ CLN-OG · ○ PHM-OP | WAITING at LAB-01 |
| HSI10290 | SITI HAJAR BINTI OMAR | 61 F | Elderly (P) | **P0031** | ● CLN-ORT · ○ PHM-OP | WAITING at CLN-ORT, 10:30 appointment |
| HSI10233 | TAN MEI LING | 57 F | Standard | **A1029** | ✓ CLN-MED · ● PHM-OP | PHARMACY stage READY, CALLED to C2 (counselling) |
| HSI10236 | MOHD FAIZAL BIN RAHIM | 40 M | Standard | **A1030** | ✓ CLN-EYE · ● BIL-01 · ○ PHM-OP | WAITING at BIL-01 (charge posted) |
| HSI10270 | RAJESWARI A/P MUTHU | 52 F | OKU (P) | **P0027** | ✓ CLN-MED · ● PHM-OP | PHARMACY stage SCREENING |
| HSI10281 | MOHD HAFIZ BIN ISMAIL | 29 M | Standard | **A1040** | ✓ LAB-01 · ● CLN-ORT | WAITING at CLN-ORT, 10:15 appointment |
| HSI10301 | HASNAH BINTI ALI | 72 F | Elderly (P) | — | ○ CLN-ORT 11:30 | Appointment SCHEDULED, not checked in (window opens 10:30) |

Displays at 09:41: CLN-ORT TV "Now calling A1031 · Room 3"; recent A0998 Room 1, A1012 Room 5, P0021 Room 2, A1005 Room 4. Room 3 door: current A1031; next P0024, A1033 (no: A1033 is at the lab), so **next P0024, A1024, A1040**.

---
*Requirements covered: REQ-50, REQ-51 (queue rule fields), REQ-52 (StationAlert), REQ-58 (StationWaitProfile, `predicted_wait_min`), REQ-61 (LabOrder, LabOrderTest, fasting weight in INV-6), REQ-01, REQ-16 (entity side), REQ-18 (series and weight fixing), REQ-38 (series entities), REQ-19 (uniqueness), REQ-20 (states), REQ-37 (INV-9), REQ-44 (service point break), REQ-56 (Facility geofence, LocationCheck), REQ-57 (companion tokens).*
