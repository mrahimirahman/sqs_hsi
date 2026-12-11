# 02 · Queue algorithm

**Owns:** eligibility, ordering, the virtual-queue hold, the *5 left* trigger, call/recall/skip/no-show timing, wait estimates, ticket numbering, and all queue and timing constants. States are defined in [01-domain-model.md](01-domain-model.md) §3.2; journey rules in [03-journey-rules.md](03-journey-rules.md).

## 1. Constants

Defined once here; referenced by name everywhere else. All are configurable per facility unless noted; defaults below.

| Constant | Default | Meaning |
|---|---|---|
| `WEIGHT_STANDARD` | 1.0 | Weight of the STANDARD category and of categories without clinic priority (§8.5) |
| `WEIGHT_PRIORITY` | 2.0 | Weight of categories with clinic priority (ELDERLY, OKU, PREGNANT by default, §8.5); waiting time counts double |
| `MAX_CALLS` | 3 | Call attempts (first call + recalls or skips) before an entry becomes NO_SHOW |
| `CALL_TIMEOUT_MIN` | 3 | Minutes after a call with no serve-start before the staff screen prompts *Recall / Skip*; no automatic state change |
| `FIVE_LEFT_THRESHOLD` | 5 | Eligible entries ahead at which the FIVE_LEFT notification fires |
| `HOLD_ON` | 0.90 | Occupancy at or above which virtual entries are held |
| `HOLD_OFF` | 0.85 | Occupancy below which held entries are released (hysteresis) |
| `MAX_HOLD_MIN` | 20 | Longest a virtual entry stays held before release regardless of occupancy (fairness) |
| `CHECK_IN_WINDOW_MIN` | 60 | Minutes before the first appointment at which self and kiosk check-in open (per station override) |
| `ESTIMATE_ALPHA` | 0.3 | EWMA smoothing factor for service time |
| `ESTIMATE_WINDOW` | 20 | Number of recent served entries feeding the EWMA |
| `PROJECTION_TICK_SEC` | 30 | Interval at which the Redis order projection is recomputed even without events |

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
| **call-next** (service point *sp*) | *sp* OPEN and not SERVING | First eligible entry → CALLED; `call_count` = 1; announce on TV, door, phone. |
| **recall** | entry CALLED or SKIPPED or NO_SHOW; `call_count` < `MAX_CALLS` (NO_SHOW: staff override allowed, logged) | `call_count` + 1; re-announce. From NO_SHOW this is a REINSTATE followed by CALL. |
| **skip** | entry CALLED | → SKIPPED; counts as one attempt; *sp* freed so call-next can proceed. Skipped entries stay recallable and are listed under *No-show / skipped*. |
| **no-show** | entry CALLED or SKIPPED | → NO_SHOW (held). Also the result of a recall attempt when `call_count` ≥ `MAX_CALLS`. |
| **serve-start** | entry CALLED | → SERVING. Rooms may configure *implicit serve-start on call*. |
| **serve-complete** | entry SERVING (or CALLED with implicit serve-start) | → DONE; journey advances; SIU^S14 out. |
| **transfer** | entry WAITING or CALLED, target OPEN | → TRANSFERRED; new entry at target with `joined_at` preserved when the target is in the same visit and day (EC-08). |
| **mark-urgent** | visit non-terminal; clinical staff role | `visit.urgent` = true; current and future entries ordered as U (INV-6); logged. |

`CALL_TIMEOUT_MIN` after a call with no serve-start, the staff screen highlights the entry and offers *Recall* and *Skip*; nothing changes automatically. A patient who re-checks in after NO_SHOW returns to WAITING at the end of the order (`joined_at` = now); keeping their place is a per-facility option, default off (EC-09).

## 7. Wait estimate

Shown on the tracker and kiosk as a range, never a promise.

```
s̄(S)        = EWMA of (SERVE_END − SERVE_START) over the last ESTIMATE_WINDOW served entries at S,
               alpha = ESTIMATE_ALPHA, floored at Station.default_service_min
active(S)    = service points at S with status OPEN
ahead(e)     = eligible entries ordered before e
remaining    = max(0, s̄(S) − elapsed of the entry currently SERVING at e's likely service point), or 0
estimate(e)  = ahead(e) × s̄(S) / max(1, active(S)) + remaining
display      = round to 5 min; show as "~N min" with a ±30 % range in the detail view
```

For PHARMACY the estimate uses the EWMA of PREPARATION → READY instead, and the tracker says "Your medicine is being prepared" until `pharmacy_stage` = READY.

Estimates are recomputed with the projection (§3) and pushed as EV tracker.position.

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

The counter screen answers the patient with the ticket, the masked name, "*n* ahead · about *m* minutes" from the tracker position, and clears after a few seconds for the next scan.

*Requirements covered: REQ-43 (arrival), REQ-07 (estimate, position), REQ-08 (virtual hold, 5 left), REQ-18 (weights), REQ-19 (numbering), REQ-38 (series), REQ-20 (no-show), REQ-23 (pharmacy eligibility), REQ-05 (`CHECK_IN_WINDOW_MIN`).*
