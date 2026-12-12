# 02 · Queue algorithm

**Owns:** eligibility, ordering, the virtual-queue hold, the *5 left* trigger, call/recall/skip/no-show timing, wait estimates and their prediction from history, ticket numbering, the automatic no-show and late-arrival rules, station capacity alerts, the lab fasting weight, and all queue and timing constants. States are defined in [01-domain-model.md](01-domain-model.md) §3.2; journey rules in [03-journey-rules.md](03-journey-rules.md).

## 1. Constants

Defined once here; referenced by name everywhere else. All are configurable per facility unless noted; defaults below.

| Constant | Default | Meaning |
|---|---|---|
| `WEIGHT_STANDARD` | 1.0 | Weight of the STANDARD category and of categories without clinic priority (§8.5) |
| `WEIGHT_PRIORITY` | 2.0 | Weight of categories with clinic priority (ELDERLY, OKU, PREGNANT by default, §8.5); waiting time counts double |
| `MAX_CALLS` | 3 | Call attempts (first call + recalls or skips) before an entry becomes NO_SHOW; also the default number of calls before the automatic no-show rule acts (§6.1) |
| `CALL_TIMEOUT_MIN` | 3 | Minutes after a call with no serve-start before the staff screen prompts *Recall / Skip*; no automatic state change, except at stations with the automatic no-show rule on (§6.1) |
| `FIVE_LEFT_THRESHOLD` | 5 | Eligible entries ahead at which the FIVE_LEFT notification fires |
| `HOLD_ON` | 0.90 | Occupancy at or above which virtual entries are held |
| `HOLD_OFF` | 0.85 | Occupancy below which held entries are released (hysteresis) |
| `MAX_HOLD_MIN` | 20 | Longest a virtual entry stays held before release regardless of occupancy (fairness) |
| `CHECK_IN_WINDOW_MIN` | 60 | Minutes before the first appointment at which self and kiosk check-in open (per station override) |
| `ESTIMATE_ALPHA` | 0.3 | EWMA smoothing factor for service time |
| `ESTIMATE_WINDOW` | 20 | Number of recent served entries feeding the EWMA |
| `PROJECTION_TICK_SEC` | 30 | Interval at which the Redis order projection is recomputed even without events |
| `AUTO_NO_SHOW_SWEEP_SEC` | 30 | Interval of the automatic no-show sweep (§6.1); property `hqs.queue.auto-no-show-sweep-sec`, not per station |
| `LATE_ARRIVAL_MIN` | off (none) | Minutes after the appointment beyond which a check-in counts as late (§6.2); set per station (`Station.late_arrival_min`, 1–480; none = rule off) through API-A20 |
| `ALERT_EVAL_SEC` | 60 | Interval at which station capacity alerts are evaluated (§11); property `hqs.alerts.evaluate-interval`, not per station |
| `ALERT_CLEAR_RATIO` | 0.80 | Fraction of the threshold below which an active capacity alert clears (hysteresis, §11); not configurable |
| `PREDICTION_HISTORY_WEEKS` | 8 | Weeks of completed entries aggregated into the station wait profile (§7.1); property `hqs.queue.prediction-history-weeks`, not per station |
| `PREDICTION_MIN_SAMPLES` | 5 | Entries served today at which the live estimate and the history weigh equally in the blend (§7.1); also sets the thin-history limit; property `hqs.queue.prediction-min-samples` |
| `FASTING_PRIORITY_UNTIL` | 10:00 | Local time until which a fasting patient's lab entry weighs like a priority category (§12); property `hqs.lab.fasting-priority-until`, not per station |

## 2. Eligibility

An entry at station *S* is **eligible** for call-next when all hold:

1. `status` = WAITING, and its JourneyStep is READY or ACTIVE (dependencies met, [03](03-journey-rules.md)).
2. For PHARMACY stations: `pharmacy_stage` = READY (REQ-16).
3. `held` = false (see §4), or `presence` = PHYSICAL.
4. The station is OPEN.
5. If the calling service point has series assigned, the entry's series is one of them (§8.4).
6. If the station has `arrival_required`, `arrived_at` is set (§10).

Entries that are not eligible are still shown to staff (greyed, with the reason) and still count for the tracker's "ahead of you" only when they are eligible themselves.

## 3. Ordering

Given the eligible set at *S* at time *t*:

1. **Urgent first.** Entries whose Visit has `urgent` = true (category URGENT or marked later), come first, among themselves FIFO by `joined_at`.
2. **Weighted waiting time.** All others are ordered by `effective_wait = weight × (t − joined_at)` descending.
3. **Ties** are broken by `joined_at` ascending, then `ticket_number` ascending.

`weight` is copied from the PriorityCategory at entry creation (INV-6). With `WEIGHT_PRIORITY` = 2.0, a priority patient who has waited 10 minutes ranks equal to a standard patient who has waited 20: priority patients move up without jumping every standard ticket.

**Where it runs.** The authoritative order is computed in `qms-core` from the station's WAITING set at every call-next and every state change (sets are small, a few hundred at most). A projection of the resulting rank is written to Redis sorted set `q:{station}` (score = rank) for the tracker and displays, and recomputed on every event and every `PROJECTION_TICK_SEC` because weighted order drifts with time ([ADR-0006](../adr/0006-ordering-in-core-redis-projection.md)). Staff screens never compute order locally.

**Call-next** takes the first eligible entry and moves it to CALLED at the calling service point. If the set is empty, the API returns 204 and the panel shows *No more tickets*. Call-next is idempotent per `Idempotency-Key` ([04](04-api.md)).

**Load balancing** between stations is a journey concern ([03 §3.4](03-journey-rules.md)), not a queue concern.

## 4. Virtual queue and hold

A patient is `presence` = VIRTUAL after choosing *Wait elsewhere* in the tracker (or by default when checked in via self QR away from the station); PHYSICAL after *I'm here* or after being called.

- **Occupancy** = PHYSICAL entries in WAITING or CALLED at *S* ÷ `waiting_capacity`.
- When occupancy ≥ `HOLD_ON`: VIRTUAL entries at *S* are set `held` = true (CallEvent HOLD) and become ineligible; their FIVE_LEFT notification is deferred (SUPPRESSED, re-evaluated on release). Staff see a *Virtual calls on hold* banner and an alert is raised (REQ-31).
- When occupancy < `HOLD_OFF`, or an entry has been held longer than `MAX_HOLD_MIN`, it is released (CallEvent RELEASE) and FIVE_LEFT is re-evaluated.
- The tracker shows a held patient "Waiting area full. We will call you shortly" and their position among eligible entries only.

Whether "hold" means *defer the call* (above) or *defer only the notification* is **OQ-03**; the default here is defer the call, which is what keeps the area from overfilling.

**Built 11 Dec 2026:** `QueueService.rebalanceHold` runs on entry creation, call-next, every release of a service point, on API-P05 and every 60 s (max-hold release); a station with `waiting_capacity` 0 never holds (API-A20 sets the capacity). The held flag is on the staff row (`held`) and in the tracker position (`held`). WalkingSkeletonIT 10.

## 5. The *5 left* trigger

For each WAITING entry *e* with a push subscription or phone, when the number of eligible entries ahead of *e* in the current order first becomes ≤ `FIVE_LEFT_THRESHOLD`, a FIVE_LEFT Notification is scheduled once per entry. Because weighted ordering can move an entry backwards briefly, the trigger is latched: once fired it is not fired again for that entry. Held entries do not fire until released (§4).

## 6. Call, recall, skip, no-show, reinstate

| Command | Precondition | Effect |
|---|---|---|
| **call-next** (service point *sp*) | *sp* OPEN, not on break, and not SERVING | First eligible entry → CALLED; `call_count` = 1; announce on TV, door, phone. |
| **pause** (*sp* on break, "Rehat") | *sp* has no CALLED or SERVING entry (else 409 `SERVICE_POINT_BUSY`, EC-35) | `paused_at` set (a second pause keeps the first time); call-next at *sp* answers 409 `SERVICE_POINT_PAUSED`; the door shows the break and no number; EV-15 (REQ-44, API-S23). |
| **resume** ("Sambung") | *sp* on break (otherwise a no-op) | `paused_at` cleared; call-next works again; EV-16 (API-S24). |
| **recall** | entry CALLED or SKIPPED or NO_SHOW; `call_count` < `MAX_CALLS` (NO_SHOW: staff override allowed, logged) | `call_count` + 1; re-announce. From NO_SHOW this is a REINSTATE followed by CALL. |
| **skip** | entry CALLED | → SKIPPED; counts as one attempt; *sp* freed so call-next can proceed. Skipped entries stay recallable and are listed under *No-show / skipped*. |
| **no-show** | entry CALLED or SKIPPED | → NO_SHOW (held). Also the result of a recall attempt when `call_count` ≥ `MAX_CALLS`. |
| **serve-start** | entry CALLED | → SERVING. Rooms may configure *implicit serve-start on call*. |
| **serve-complete** | entry SERVING (or CALLED with implicit serve-start) | → DONE; journey advances; SIU^S14 out. |
| **transfer** | entry WAITING or CALLED, target OPEN | → TRANSFERRED; new entry at target with `joined_at` preserved when the target is in the same visit and day (EC-08). |
| **mark-urgent** | visit non-terminal; clinical staff role | `visit.urgent` = true; current and future entries ordered as U (INV-6); logged. |

**Next-patient preview** (REQ-45, API-S25): the call panel asks which entry call-next would pick now at *sp*. The preview runs the same selector as call-next (eligibility §2, order §3, the point's series §8.4) and changes nothing; it answers *none* when no entry is eligible, and it is reloaded with every queue reload, so it can differ from the actual call if the queue changes in between.

`CALL_TIMEOUT_MIN` after a call with no serve-start, the staff screen highlights the entry and offers *Recall* and *Skip*; nothing changes automatically unless the station has the automatic no-show rule on (§6.1). A patient who re-checks in after NO_SHOW returns to WAITING at the end of the order (`joined_at` = now); keeping their place is a per-facility option, default off (EC-09).

### 6.1 Automatic no-show (REQ-50)

Per station, off by default (migration V10, set through API-A20, settings tab "Peraturan giliran"). Station fields: `auto_no_show_enabled` (default false), `auto_no_show_after_calls` (1–10; none = `MAX_CALLS`) and `auto_requeue_once` (default true).

| Rule | Behaviour |
|---|---|
| Sweep | Every `AUTO_NO_SHOW_SWEEP_SEC`, at each station with the rule on, the system looks at CALLED entries. |
| When it acts | The entry has been called at least `auto_no_show_after_calls` times (first call and recalls) and `CALL_TIMEOUT_MIN` has passed since `last_called_at` without serve-start. SERVING, SKIPPED and NO_SHOW entries are never touched. |
| First time: re-queue | If `auto_requeue_once` is on and the entry has not been re-queued yet (`requeue_count` = 0): back to WAITING at the end of the order (`joined_at` = now) with the **same ticket number**; `call_count` reset to 0; `requeue_count` + 1; service point freed so call-next can proceed. CallEvent SKIP (note `AUTO_REQUEUE`); events `entry.skipped` (with `requeued` true) and EV-02 `queue.updated`. The call panel shows the chip "Diulang giliran". |
| Next time, or re-queue off | → NO_SHOW (`held`), as a staff no-show: CallEvent NO_SHOW (note `AUTO`), EV-07 `entry.no_show`. |
| Staff | Can still recall a SKIPPED or NO_SHOW entry (§6 *recall*, reinstate); a manual recall before the sweep acts simply restarts the timeout from the new call. |
| Audit | Every automatic action is written with actor SYSTEM: `queue.auto_requeue` or `queue.no_show` with reason `AUTO_NO_SHOW`. |

With the rule off (the default) `CALL_TIMEOUT_MIN` only prompts staff, as in §6.

### 6.2 Late arrival (REQ-51)

Per station, off by default: the station's `LATE_ARRIVAL_MIN` (column `late_arrival_min`, migration V10; none = off).

| Rule | Behaviour |
|---|---|
| When judged | When the queue entry is created: the visit's check-in time against the appointment of **that step** (the station's own appointment, not the first of the day). |
| Late | Check-in more than `LATE_ARRIVAL_MIN` after the appointment: `late_min` is recorded on the entry; the entry keeps its category label but takes `WEIGHT_STANDARD`; its `joined_at` is never earlier than the check-in time. |
| `arrival_required` stations | Judged again at the counter scan (API-S22, §10), with the scan time as reference; if late, `joined_at` becomes the scan time. An entry already late is left alone. |
| Not affected | URGENT patients stay at the front (§3); walk-ins and entries without an appointment are never late; a patient on time is unchanged. |
| Visible | QueueEntryView (API-S01) carries `late`, `late_min`; the tracker position (API-P03, EV-09) carries `late`; the call panel grid and the tracker show the chip "Lewat". |
| Audit | `queue.late_arrival` with actor SYSTEM, weight before and after, `late_min`, `joined_at`. |

This changes the weight after INV-6's creation point only at `arrival_required` stations, where the counter scan is when the patient enters the callable queue.

## 7. Wait estimate

Shown on the tracker as a range, never a promise. Rewritten 11 Dec 2026 for the prediction from history (REQ-58, migration V15); the live part is the EWMA of before.

```
live(S)      = EWMA of (SERVE_END − SERVE_START) over the last ESTIMATE_WINDOW served entries at S,
               alpha = ESTIMATE_ALPHA, floored at Station.default_service_min
active(S)    = service points at S with status OPEN and NOT on break (§6 pause); on a station whose
               counters are split by series (§8.4), only the points that call the patient's series
ahead(e)     = eligible entries ordered before e
hist         = pooled history for the hours the wait spans (§7.1), or none
today        = entries served at S since local midnight
w            = today / (today + PREDICTION_MIN_SAMPLES)          (1 when there is no history, 0 when nothing served today)
mid          = w × live + (1 − w) × hist.service_median
high         = w × live × 1.3 + (1 − w) × hist.service_P80
estimate(e)  = round5(ahead(e) × mid / max(1, active(S)))
range(e)     = low = estimate(e); high = ceil5(ahead(e) × high / max(1, active(S))), at least low + 5 when ahead > 0
display      = "~15–25 min" (low–high); "~N min" when the range collapses; hint "Anggaran kasar" when confidence is low
```

**A room on break no longer counts.** Since 11 Dec 2026 a service point with `paused_at` set (REQ-44) is excluded from `active(S)`, so the estimate grows while a room rests; it was counted before (the former open item of [plan/05](../plan/05-backlog.md) E5.7 is closed).

Each estimate carries `estimate_source` ∈ {`live` (no usable history), `history` (nothing served today yet), `blend`} and `estimate_confidence` ∈ {`high`, `medium`, `low`}: the history is *thin* below 3 days with service in the hours used or below 4 × `PREDICTION_MIN_SAMPLES` served entries; the live side is *thin* below `PREDICTION_MIN_SAMPLES` served today; `high` when neither is thin, `medium` when one is, `low` when both are. The 1.3 factor is the former ±30 % band kept for the live side.

For PHARMACY the estimate uses the EWMA of PREPARATION → READY instead, and the tracker says "Your medicine is being prepared" until `pharmacy_stage` = READY; pharmacy entries take no part in the history or in the accuracy metric.

Estimates are recomputed with the projection (§3) and pushed as EV-09 `tracker.position` with the range, source and confidence (API-P03). The staff queue (API-S01) carries the same prediction once per station for the **last eligible entry** (`station.expected_wait`), shown on the call panel as the chip "Anggaran tunggu (terakhir)".

### 7.1 Wait profile and prediction from history (REQ-58)

Built 11 Dec 2026 (`WaitProfileService`, `WaitPrediction`; migration V15). Aggregates only, no patient data ([ADR-0021](../adr/0021-ai-model-hosting-and-data-minimisation.md)).

| Topic | Rule |
|---|---|
| Profile | StationWaitProfile ([01 §2.4](01-domain-model.md)): one row per station × ISO weekday (1 = Monday .. 7 = Sunday) × local hour (facility time zone) over the `PREDICTION_HISTORY_WEEKS` weeks before the build day (the build day itself is excluded). Service time SERVE_START → SERVE_END goes to the hour service started: `samples`, `days` with service, median and P80. Wait `joined_at` → first CALL goes to the hour the patient joined: `wait_samples`, median and P80. `throughput_per_hour` = samples ÷ days; `open_points` = mean distinct service points serving in the hour. Only entries that ended DONE count. |
| Build | Nightly at 02:15 facility time (cron property `hqs.queue.prediction-rebuild-cron`), and on demand through API-A26 (ADMIN, audited `queue.wait_profile.rebuild`); a build replaces every row. The prediction reads a cached copy, refreshed after a build and every 10 minutes. |
| History pool | The buckets of the current hour and of the hours the live wait reaches (`ahead × live / active`, at most 3 hours ahead) are pooled, weighted by `samples`; `days` is the largest of the buckets. No bucket with service data → `hist` = none and the estimate is `live` only. |
| Prediction | §7 above: `w` moves from the history towards today's live EWMA as the day's served count passes `PREDICTION_MIN_SAMPLES`. The history enters as service time per patient; the station's wait medians are for the report page, not for the blend. |
| Stored at join | `QueueEntry.predicted_wait_min` = `estimate` when the entry is created (its own place in the order, counting the entries ahead of it). |
| Accuracy | At the entry's **first** call, \|`predicted_wait_min` − actual `joined_at` → CALL\| is recorded in the distribution summary `qms_prediction_abs_error_minutes{station}` ([09 §4](09-nfr-operations.md)); pharmacy and entries without a stored prediction are skipped. The REQ-58 target (70 % of calls inside the displayed range) is read from this metric and the P80 band; not yet on a dashboard. |
| Read | API-A25 `GET /admin/wait-profile?station=&dow=` (ADMIN or MANAGEMENT) returns the rows with the window and build time; the page "Profil masa menunggu" (SCR-17, [06 §13](06-screens.md)) draws the median wait per hour with the P80 tick. |
| Not built | A reason line on the tracker ("Monday history, 2 rooms open"); the range on the kiosk slip and the TV; a per-station switch; the former single figure stays as `estimate_min` = `low` for older clients. |

## 8. Ticket numbering and series

Settled on 8 Dec 2026 from HSI's registration practice ([source](../source/hsi-registration-series-2026-12-08.md), REQ-38, [ADR-0018](../adr/0018-ticket-series-per-issuing-location.md)). The letter of a ticket names a **series**, that is a counter group at one location. It is not a priority level.

### 8.1 Series and issuing locations

An **issuing location** is a place that hands out numbers (kiosk and counters together), for example the main registration hall. A **ticket series** (BM *pangkal*) belongs to one issuing location and has:

| Field | Meaning |
|---|---|
| `code` | One letter, unique in the facility for the day, so a number identifies one visit |
| `name_bm`, `name_en` | Shown on the kiosk slip and the TV, e.g. "Pangkal 2 · Kaunter 5–7" |
| `service_points` | The counters or rooms that serve this series; they call only this series (§8.4) |
| `digits` | Zero-padded width, default 4 |
| `ordering` | WEIGHTED (default, §3) or FIFO |
| `rules` | How a patient is assigned to this series (§8.2) |

### 8.2 Choosing the series when a number is issued

Rules of all series at the location are evaluated in `rank` order. The first match wins.

1. **CATEGORY.** The visit's priority category (§8.5) is in the rule's list. At HSI: ELDERLY, OKU, PENSIONER or BLOOD_DONOR → C.
2. **DEPARTMENT.** The department of the patient's earliest open appointment today is in the rule's list. Departments are matched by HIS clinic or location code through `Station.his_code` and `Station.department`.
3. **REDIRECT.** The department does not take a number here. The kiosk shows the rule's message, for example "Dental: register at the dental counter downstairs", and issues nothing (EC-24).
4. **DEFAULT.** Fallback for walk-ins and unmapped departments (EC-25, OQ-18).

The counter may choose the series by hand for a walk-in (API-S11). The chosen series is stored on the visit and never changes (INV-6).

### 8.3 Allocation

- Format `{series}{N…}` zero-padded to the series' `digits`, e.g. `A0024`, `B0157`, `C0009`.
- The sequence resets daily per `(facility, service_date, series)` and starts at 1 (INV-3). Allocation is a row-locked upsert on TicketSequence inside the transaction that creates the entry.
- **One number all day** (`Facility.ticket_scope` = FACILITY, REQ-01): the first number a visit receives, normally at registration, is its Visit ID and is reused for every later entry of the visit. A location configured with `own_numbering` (for example a separate dental registration) gives every entry at its stations a number from its own series, even when the visit already has one from elsewhere; the Visit ID stays the first number. STATION scope, one number per station everywhere, remains available.
- Rollover past the series width is EC-06 (default: grow by one digit; displays are sized for five).

### 8.4 Serving by series

When a service point has series assigned, eligibility (§2) gains a fifth condition: the entry's series is one of the service point's series. Counter 6 at HSI calls only B tickets, and counters 8–10 call only C tickets. Within the series, ordering follows the series' `ordering`: WEIGHTED uses §3, FIFO uses `joined_at`. Priority at registration therefore comes from dedicated counters, not from weights. At clinics and pharmacy, service points have no series filter, and §3 orders all eligible entries by the category weight.

The registration TV follows the same split: it shows one column per series with that series' counters ("Pangkal 1 · Kaunter 1–4"), each with its current call and the last three calls (REQ-49, [06 §9](06-screens.md)).

### 8.5 Priority categories

| Category | How it is known | HSI series | Weight in clinics |
|---|---|---|---|
| STANDARD | Default | A or B by department | `WEIGHT_STANDARD` |
| ELDERLY (*warga emas*) | HIS: age ≥ 60, citizen (`nation_code` = MYS), not a pensioner, mirroring the HIS rule `CheckWargaEmas` | C | `WEIGHT_PRIORITY` |
| OKU | HIS `persons.person_is_oku` | C | `WEIGHT_PRIORITY` |
| PENSIONER (*pesara*) | HIS `persons.occupation_code` = pension code (entitlement PE, PE2) | C | `WEIGHT_STANDARD` until OQ-20 |
| BLOOD_DONOR (*penderma darah*) | Declared at the kiosk, verified against the donor book at the counter (no HIS flag) | C | `WEIGHT_STANDARD` until OQ-20 |
| PREGNANT | Counter or active order flag (OQ-08) | Not a registration series at HSI (OQ-20) | `WEIGHT_PRIORITY` |
| URGENT | Doctor's order | No series; a flag on the visit (INV-6) | Front of queue (§3) |

A category that cannot be shown at the counter is removed with an audit entry, and the number stays (EC-23).

### 8.6 Pilot seed: HSI main registration (migration V3)

| Series | Counters | Rule | Values |
|---|---|---|---|
| A · Pangkal 1 | Kaunter 1–4 | DEPARTMENT (rank 2) | Ortho, wound, STO, spine, sport injection, XOA; surgical, SFUC, plastic, urology, ERCP, scope, breast, EUS; burn unit; physio, rehab, OCT, OCC; diet and nutrition; oncology, CT simulation, chemo, daycare, radiotherapy, DC, PDC; ophthalmology; dermatology, phototherapy |
| B · Pangkal 2 | Kaunter 5–7 | DEPARTMENT (rank 2) | Paediatrics (MOC, DMC, CDC, neonate, renal, neuro), ENT, speech, audiology, BSER, oral; IMC, medical, MOPD, gastro, cardio, geriatrics; MTAC; X-ray, radiology, CT, mammogram, MRI; haemodialysis, CAPD, nephrology; O&G, SCOG, gynae; PAC, anaesthesia, pain, APS; psychiatry, counselling; TCM; ward review and chest pain (under IMC) |
| C · Pangkal 3 | Kaunter 8–10 | CATEGORY (rank 1) | ELDERLY, OKU, PENSIONER, BLOOD_DONOR |
| — | — | REDIRECT (rank 3) | Dental → dental registration downstairs |
| A · Pangkal 1 | — | DEFAULT (rank 9) | Walk-ins and unmapped departments, until OQ-18 |

Department names are mapped to HIS clinic codes in discovery (OQ-21). Series C is FIFO, so counters 8–10 serve priority patients strictly by arrival; A and B are WEIGHTED. Kiosk `kiosk-1` and station REG-01 belong to REG-MAIN, which is also the facility's default location.

### 8.7 Changing the configuration

Everything in §8.1–8.6 is data. An ADMIN changes it at runtime through the settings screen of the staff console or the API (API-A01..A04, API-A16..A19 in [04](04-api.md)); every change is audited and applies from the next check-in or call. API-A19 answers "which series would this patient get?" for a real MRN or for a category and department, before a change goes live. Issued tickets never change series (INV-6).

## 9. Worked examples

Using the [canonical dataset](01-domain-model.md#7-canonical-sample-dataset), station CLN-ORT at 09:41, five rooms, s̄ = 12 min, four rooms active.

| Ticket | Series | `joined_at` | Waited | `effective_wait` | Order |
|---|---|---|---|---|---|
| P0024 | P | 09:29 | 12 | 24 | 1 |
| A1024 | A | 09:20 | 21 | 21 | 2 |
| A1040 | A | 09:35 | 6 | 6 | 3 |
| P0031 | P | 09:38 | 3 | 6 | 4 (tie with A1040 → earlier `joined_at` wins) |

- Call-next from Room 3 at 09:41 → **P0024** CALLED (A1031 was called at 09:41 from Room 3 in the dataset; in this example Room 3 has just completed A1031).
- A1024's tracker: ahead = 0 after P0024 is called → position 1; estimate = 0 × 12 / 4 + remaining ≈ "~5 min" (rounded). FIVE_LEFT fired earlier when ahead first reached 5.
- If a doctor marks A1040 urgent at 09:42, the order becomes A1040, A1024, P0031.
- If occupancy at CLN-ORT reaches 0.90 (41 of 45 physical), new VIRTUAL entries are held; P0031, if virtual, would be ineligible until occupancy drops below 0.85 or 20 minutes pass.

---
## 10. Arrival at a station (REQ-43)

A station's counter has a USB QR scanner (a keyboard wedge: it types the scanned text and sends Enter) on the counter PC, with the counter arrival screen (SCR-21) focused. The patient scans the QR on the ticket slip or on the phone tracker; staff may type the ticket number instead.

| Rule | Behaviour |
|---|---|
| What is scanned | The slip and phone QR carry the tracker URL (`…/t/pt_…`). API-S22 accepts the URL, the bare `pt_` token, or a ticket number such as `A0003`. |
| What is recorded | `arrived_at` on the visit's live entry **at this station**; `presence` becomes PHYSICAL. The first time is kept: a second scan answers `first_arrival: false` with the original time. Audit `queue.arrive`, event EV-14 to the station's staff stream, tracker position refreshed. |
| Registration | An entry created by a check-in at a REGISTRATION station is arrived at creation: the patient is standing there. |
| Implied arrival | Serve-start or done on an entry without `arrived_at` sets it: the patient evidently came. |
| Wrong station | The visit has no live entry here: 409 `NOT_AT_STATION` naming the station(s) where it is live, in the request language (EC-32). Nothing is recorded. |
| Not checked in | An appointment code (`pa_`, from the SMS link) rather than a visit code: 409 `NOT_CHECKED_IN` (EC-34). |
| Unknown or expired | 404 for an unknown code or ticket; 410 for an expired token. |
| `arrival_required` | Per station (API-A20, default off). When on, un-arrived entries are not eligible (§2 rule 6) and show the reason `NOT_ARRIVED`; when off, arrival is information for the call panel only. |
| Late arrival | At an `arrival_required` station with `LATE_ARRIVAL_MIN` set, the scan is judged against the step's appointment; a late patient joins at the scan time at standard weight (§6.2, REQ-51). |

The counter screen answers the patient with the ticket, the masked name, "*n* ahead · about *m* minutes" from the tracker position, and clears after a few seconds for the next scan.

## 11. Station capacity alerts (REQ-52)

Per station, off by default (migration V11): `wait_alert_minutes` (longest current wait) and `queue_length_alert` (number WAITING); none or 0 = off. Set through API-A22 (settings tab "Amaran kapasiti").

| Rule | Behaviour |
|---|---|
| Evaluation | Every `ALERT_EVAL_SEC`, for each station with a threshold: the longest current wait among WAITING entries (now − `joined_at`, minutes) and the WAITING count. |
| Raise | Value ≥ threshold and no active alert of that kind: a StationAlert is opened (at most one active per station and kind), EV-17 `station.alert_raised` to the station's staff stream; counter `qms_station_alerts_raised_total` + 1. While active the peak value is kept. |
| Clear | Value < `ALERT_CLEAR_RATIO` × threshold now in force, or the threshold switched off: `cleared_at` and the value are recorded, EV-18 `station.alert_cleared`. |
| Threshold change | Re-evaluated at once with the new threshold (EC-37). |
| Where shown | Call panel banner (API-S26, SCR-11), settings tab with active alerts and history (API-A22, SCR-19), Prometheus gauges ([09 §4](09-nfr-operations.md)). |

## 12. Lab queue: fasting weight and collection (REQ-61)

Built 11 Dec 2026 (module `lab`, `LabService`, `LabRules`; migration V16). Where the LAB step sits in the journey is [03 §3.1](03-journey-rules.md); this section is the queue at the LAB station itself. Lab counters call, recall, skip and mark no-show with the ordinary commands (§6, API-S03..S06); the station is a normal station for eligibility (§2) and ordering (§3), with two additions.

| Rule | Behaviour |
|---|---|
| Fasting weight | A WAITING lab entry of a patient with a fasting order (`LabOrder.fasting`, [01 §2.2](01-domain-model.md)) takes `WEIGHT_PRIORITY` until `FASTING_PRIORITY_UNTIL` local time when that is higher than its own category weight; a late entry's own weight is `WEIGHT_STANDARD` (§6.2). After the cut-off the entry returns to its own weight. Pure function `LabRules.weight`. |
| When applied | On every `queue.updated` at a LAB station (the weights of all WAITING entries there are re-checked) and by a job every minute, so the weight ends at the cut-off even when the queue does not change. Weights change in place; the number and order rules do not (INV-6 is otherwise unchanged: this is the one weight that varies with the clock). |
| Urgent | An order with `priority` URGENT is shown as "Segera" on the lab console; it does not by itself move the visit to the front (that is `visit.urgent`, §3). |
| Sample taken | "Sampel diambil" (API-S28) on a CALLED or SERVING entry: serve-start if only called, then serve-complete; the patient's open lab orders at the station get `collected_at` / `collected_by`; audit `lab.collected`; EV-19 `lab.stage_changed` (COLLECTED). Whatever else completes the lab entry (serve-complete from the HIS call panel) records the collection the same way. The journey advances per [03 §4](03-journey-rules.md): to the clinic, or it holds the clinic for the result. |
| Result ready | MSG-09 ([05 §5](05-his-integration.md)) sets `result_ready_at`; EV-19 (RESULT_READY) and a `queue.updated` reach the lab console; the tracker is told "Keputusan sedia — sila ke {klinik}" when the clinic step becomes ACTIVE. |
| Board | API-S27 groups the station's live entries into *Menunggu* (WAITING), *Dipanggil* (CALLED, SERVING) and the missed ones (SKIPPED, NO_SHOW), and adds today's collected orders at the station as cards *Diambil* (collected, result pending) and *Keputusan sedia* (every order of the patient has a result), one card per patient, newest first; test names only, never results. |
## 13. Family group (REQ-62)

One guardian, several patients: a parent registers two children one after the other. The second check-in names the first child's tracker token (`group_token` on API-D02, API-D10 and API-P15); the visits join one `visit_group` (migration V17) of at most `GROUP_MAX` = 4. Nothing else is shared: each child keeps their own visit, ticket (same series when registered at the same location), HIS encounter, payment and tracker link, and the group carries no personal data.

Three rules, all applied to the station's ordered list of §3; the eligibility of §2 is unchanged:

1. **Anchor.** For ordering, every member of a group takes the earliest `joined_at` among the group's eligible entries at that station. With equal weights the members therefore sort adjacent, in ticket order, and a patient who registered between the two children sorts after both. Weights still apply per entry, so a priority child may sort ahead of a standard sibling.
2. **One room at a time (defer).** While a member is CALLED or SERVING at one room, the other rooms of the station skip the group's waiting members and call the next non-member. The guardian is never asked to be in two rooms at once (EC-56).
3. **Follow.** The room that completed a member within `GROUP_FOLLOW_WINDOW` (30 min) calls the group's next waiting member first, even when a priority patient has a longer weighted wait, unless the head of the list is urgent (§3). Once the family is done the room is back to the weighted order (EC-57).

The tracker position ("ahead") of a member counts from the anchor, so the second child sees exactly one more ahead than the first. Groups act per station: a child sent to the lab while the sibling stays at the clinic is ordered alone at the lab (EC-55). A member who does not answer is handled by §6 alone; the siblings keep their place (EC-58). Staff see a family icon on the grid row (`group_size`); the kiosk slip and the tracker list the family's numbers; API-P20 gives the registering phone a tracker token per member and refuses a companion link (EC-48). Open: OQ-32.


---
*Requirements covered: REQ-50 (automatic no-show), REQ-51 (late arrival), REQ-52 (capacity alerts), REQ-58 (prediction from history, §7, §7.1), REQ-61 (lab fasting weight and collection, §12), REQ-43 (arrival), REQ-44 (break, excluded from the estimate), REQ-45 (preview), REQ-49 (TV by series), REQ-07 (estimate, position), REQ-08 (virtual hold, 5 left), REQ-18 (weights), REQ-19 (numbering), REQ-38 (series), REQ-20 (no-show), REQ-23 (pharmacy eligibility), REQ-05 (`CHECK_IN_WINDOW_MIN`).*
