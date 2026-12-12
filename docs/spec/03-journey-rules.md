# 03 · Journey rules

**Owns:** how a Visit's journey (the ordered list of stations) is built at check-in and advanced during the day, the five rule types and their configuration, and the check-in window behaviour. Queue ordering *within* a station is [02-queue-algorithm.md](02-queue-algorithm.md); entities and states are [01-domain-model.md](01-domain-model.md).

## 1. Inputs

| Input | Source | Used for |
|---|---|---|
| Today's appointments for the patient | HIS SIU ([05](05-his-integration.md)) | One candidate step per distinct station |
| Lab orders | HIS ORM (MSG-04, with `pre_clinic`, `wait_for_result`, `fasting`, tests; MSG-09 result ready) | LAB step and its placement (§3.1); the clinic's wait for the result (§4) |
| Prescriptions | HIS RDE | PHARMACY step (created when the RDE arrives, not at check-in) |
| Charges | HIS charge feed (OQ-06) | BILLING step |
| Walk-in first station | Counter staff (REQ-04) | First step when there is no appointment |
| Stations | Admin config (REQ-28): `his_code`, type, hours, status, capacity | Mapping and eligibility |
| Sequencing rules | Admin config, ordered by `priority` | §3 |

## 2. Building the journey at check-in

1. **Collect candidates.** One JourneyStep per distinct station among today's appointments (two appointments at the same station become one step, EC-01) and open lab orders. A walk-in gets the station chosen by counter staff. `origin` records where each step came from.
2. **Apply rules in `priority` order** (§3). Rules add `depends_on` edges, insert steps, or set station parameters. A rule that references a station type not present in the journey does nothing.
3. **Assign `seq`** by a topological sort of `depends_on`; ties by appointment time, then by rule LOAD_BALANCE (§3.4).
4. **Activate the first step(s).** A step is READY when every `depends_on` step is DONE or SKIPPED and its station is OPEN (INV-12). Among READY steps exactly one becomes ACTIVE and gets a QueueEntry (the patient stands in one queue at a time); LOAD_BALANCE picks which when several are READY. PHARMACY is the exception: its entry exists from the RDE with `pharmacy_stage` = SCREENING and is not eligible for calling until READY ([02 §2](02-queue-algorithm.md)).
5. **Issue the ticket** for the ACTIVE entry (INV-3) and the tracker token.

The journey is rebuilt incrementally, never from scratch, when a new HIS order or appointment arrives during the day (§4).

## 3. Rule types

Each SequencingRule has `type`, `config` (JSON), `priority` (lower runs first), `active`, `note`. Defaults below are seeded for the pilot and editable in the admin screen (REQ-15, REQ-28).

### 3.1 DEPENDENCY: "lab before clinic"

```json
{ "before": "LAB", "after": "CLINIC", "reason_en": "Results must be ready before the doctor", "override_roles": ["COUNTER", "CLINIC"], "during_consultation": "AFTER" }
```

If the journey contains a `before`-type step and one or more `after`-type steps, every `after` step gets `depends_on` the `before` step. Staff with an `override_roles` role may skip the dependency (EC-03): the LAB step is marked SKIPPED with a reason and the clinic step becomes READY; the override is audited (not built yet).

**Placement of a LAB step from a lab order (REQ-61, built 11 Dec 2026, migration V16).** A lab order (MSG-04) carries `pre_clinic`; the engine decides once per order where its LAB step goes and records it on the order (`LabOrder.placement`, [01 §2.2](01-domain-model.md)):

| Order says | A clinic step is ACTIVE or DONE | Placement |
|---|---|---|
| `pre_clinic` true (a "pre-clinic blood test" ordered in advance) | any | BEFORE_CLINIC: the rule above applies, the clinic steps depend on the lab |
| `pre_clinic` false | any | AFTER_CLINIC: the lab depends on every open CLINIC step, and no clinic depends on it |
| not stated | yes (ordered during or after the consultation) | the rule setting `during_consultation`: AFTER (default, seeded by V16) or BEFORE |
| not stated | no (ordered in advance) | BEFORE_CLINIC, as the rule says |

`during_consultation` is edited through API-A03 only; there is no field for it in the settings screen yet. An after-clinic lab waits for all open clinic steps of the day (EC-52); a pre-clinic order that arrives while the patient already queues at the clinic does not pull the patient out (EC-51).

### 3.2 LAST: "pharmacy is always last"

```json
{ "station_type": "PHARMACY", "trigger": "HIS_ORDER:PRESCRIPTION", "entry_stage": "SCREENING" }
```

A PHARMACY step is created only when the trigger arrives (INV-4) and is placed after every other step: it `depends_on` all non-pharmacy steps that are not yet DONE or SKIPPED. Its QueueEntry is created immediately in `entry_stage` so pharmacists can start screening while the patient is still at the clinic (REQ-16). A second RDE for the same visit merges into the same step and resets the stage to SCREENING (EC-12).

### 3.3 CONDITIONAL: "billing when there is a charge"

```json
{ "insert": "BILLING", "when": "HIS_ORDER:CHARGE", "after": ["CLINIC"], "before": ["PHARMACY"], "note_en": "Follows HIS payment status" }
```

When the trigger arrives, a BILLING step is inserted that `depends_on` the last `after`-type step and becomes a dependency of every `before`-type step (INV-5). If the charge is reversed (trigger cancelled) before the step is ACTIVE, the step is CANCELLED. How the QMS learns of a charge is **OQ-06**.

### 3.4 LOAD_BALANCE: "choose the shorter queue"

```json
{ "among": ["LAB", "CLINIC"], "metric": "ESTIMATED_WAIT", "respect_appointment_time": true, "tie_break": "APPOINTMENT_TIME" }
```

When more than one step is READY with no dependency between them, activate the one with the lowest estimated wait ([02 §7](02-queue-algorithm.md)). With `respect_appointment_time`, a step whose appointment is more than `CHECK_IN_WINDOW_MIN` in the future is not chosen while another is available. Re-evaluated each time a step completes.

### 3.5 VIRTUAL_QUEUE: "notify at 5 left, hold at 90 %"

```json
{ "notify_ahead": "FIVE_LEFT_THRESHOLD", "hold_on": "HOLD_ON", "hold_off": "HOLD_OFF", "max_hold_min": "MAX_HOLD_MIN", "stations": ["*"] }
```

Supplies the per-station parameters consumed by [02 §4–5](02-queue-algorithm.md). Values may name a constant (facility default) or a number (station override).

### 3.6 FIRST: "registration counter before anything else"

```json
{ "station_type": "REGISTRATION", "channels": ["KIOSK", "SELF_QR"] }
```

For visits checked in on one of `channels` (all channels when empty), adds a step at a station of `station_type`, preferring the one at the visit's issuing location, and makes every other step depend on it. This is HSI's practice today: take a number, register at the counters of your series ([02 §8](02-queue-algorithm.md)), then go to the clinic with the same number. Seeded **off** (priority 5); an ADMIN switches it on with API-A03 or the settings screen.

### 3.7 Evaluation order and conflicts

Default priorities: FIRST 5, DEPENDENCY 10, CONDITIONAL 20, LAST 30, LOAD_BALANCE 40, VIRTUAL_QUEUE 50. Rules never remove steps. If two rules produce a cycle in `depends_on`, the later rule is ignored for that visit and an admin alert is raised. Rule changes apply to visits checked in after the change; existing journeys keep their edges.

## 4. Advancing the journey during the day

| Trigger | Engine action |
|---|---|
| QueueEntry → DONE | Step DONE. Recompute READY set; activate the next step (LOAD_BALANCE if several); create its entry; EV tracker.position with the new station. If no step remains, Visit → COMPLETED. |
| QueueEntry → SKIPPED/NO_SHOW | Step stays ACTIVE; nothing advances. |
| RDE arrives | Create or merge the PHARMACY step (§3.2). Tracker shows "Pharmacy added". |
| Charge arrives | Insert BILLING step (§3.3). |
| Lab order arrives (MSG-04) | Add or update the LAB step with `origin` HIS_ORDER and place it (§3.1); if nothing is ACTIVE and the step is READY, activate it. A second order for the same station merges into the same step (one step per station and visit, INV-2); an order that arrives after the LAB step is DONE does not reopen it (EC-50). Tracker shows the lab step and the fasting note. |
| Lab entry DONE with `wait_for_result` | The LAB step is DONE, but a CLINIC step that depends on it stays PLANNED while any of the patient's active lab orders has `wait_for_result` and no `result_ready_at`; the tracker says "Sampel diambil — tunggu keputusan" (EC-53). Other steps advance as usual. |
| Lab result ready (MSG-09) | `result_ready_at` set on the order; the READY set is recomputed and the clinic step becomes ACTIVE with an entry under the **same ticket number**; tracker "Keputusan sedia — sila ke {klinik}"; EV-19 to the lab console. |
| New appointment for today (SIU^S12) after check-in | Add a step; apply rules; if nothing is ACTIVE, activate it. |
| Appointment cancelled (SIU^S15) | If its step is PLANNED/READY → CANCELLED; if ACTIVE → staff decide (EC-07 pattern). |
| Staff *add station* (API-S13) | Add step with `origin` STAFF, placed after the current step unless staff set otherwise. |
| Staff *transfer* (API-S09) | Current step's station changes; entry TRANSFERRED and recreated ([02 §6](02-queue-algorithm.md)). |
| Station → CLOSED while steps READY/ACTIVE | EC-07: staff choose transfer or hold; no automatic cancellation. |
| End-of-day sweep | Visits with open steps → ABANDONED (EC-10). |

## 5. Check-in window and early entry

- A patient may check in from `CHECK_IN_WINDOW_MIN` before the **earliest** appointment of the day (station override allowed) until the station closes.
- Kiosk and self check-in **before** the window are refused with the opening time ("Check-in opens 10:30"), EC-14. The Visit stays PLANNED.
- Counter staff may **allow early entry** (API-S14): the Visit is created CHECKED_IN with `allow_early_by` set and the first step activated at once. The counter grid shows such rows as *Not yet active* only while the step is PLANNED, i.e. when staff chose to register but not activate.
- Walk-ins have no window.
- Self check-in by poster QR additionally requires the QR to belong to the station of an appointment today and, where the device allows it, a location within the facility geofence ([08 §4](08-security-pdpa.md)): checking in by location (REQ-56, API-P18) enforces it; checking in without location is accepted as `location_unverified`.

## 6. Worked examples (canonical dataset)

**Nur Aina (A1024)**: appointments LAB 08:00 and CLN-ORT 10:00. Candidates {LAB-01, CLN-ORT}. DEPENDENCY → CLN-ORT depends_on LAB-01. Seq: LAB-01 (1), CLN-ORT (2). LAB-01 READY → ACTIVE, entry A1024. Lab DONE 08:47 → CLN-ORT READY → ACTIVE, entry A1024 (same number, FACILITY scope). 10:21 serve-complete; RDE arrived 10:19 → PHARMACY step created at 10:19 in SCREENING, becomes READY when CLN-ORT is DONE; stage READY at 10:45 → eligible; called 10:48; DONE 10:52 → Visit COMPLETED, total 2 h 41 min.

**Mohd Faizal (A1030)**: appointment CLN-EYE 09:00; charge posted at 09:30 during consultation → CONDITIONAL inserts BIL-01 after CLN-EYE and before PHARMACY (not yet existing). RDE 09:32 → PHARMACY step depends_on BIL-01. Clinic DONE 09:35 → BIL-01 ACTIVE. Pharmacy screening proceeds in parallel.

**Walk-in**: counter creates a Visit with first station CLN-MED and category STANDARD; no appointment; HIS record found by MRN (EC-02). Later RDE adds pharmacy as usual.

**Two READY steps**: a patient with CLN-MED 09:00 and CLN-EYE 09:30 and no lab. No dependency; LOAD_BALANCE picks the lower estimated wait at 08:50, but `respect_appointment_time` keeps CLN-EYE unchosen until 08:30 + window.

---
*Requirements covered: REQ-15, REQ-16, REQ-17, REQ-61 (lab placement and wait for the result), REQ-05 (window), REQ-04 (walk-in, early entry), REQ-28 (configuration surface).*
