# 04 · API

**Owns:** the REST surface of `qms-core` by caller, the authentication model, the error model, and the Server-Sent Event (SSE) catalogue. Endpoints are referenced from [06-screens.md](06-screens.md) by `API-Xnn`; events by `EV-nn`. Message topics between services are in [05-his-integration.md](05-his-integration.md).

## 1. Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1`; breaking changes go to `/api/v2` behind the gateway |
| Format | JSON (UTF-8); timestamps ISO 8601 with offset (`2026-12-08T09:41:00+08:00`); ids are UUIDs except ticket numbers and MRNs |
| Errors | RFC 9457 `application/problem+json` with `type`, `title`, `status`, `detail`, `code` (§7) and `instance` (request id) |
| Commands | Every POST that changes state accepts `Idempotency-Key` (UUID). A repeat with the same key returns the first response; a different body under the same key → 422 `IDEMPOTENCY_MISMATCH`. Keys live 24 h. |
| Lists | `?page=&size=` (default 50, max 200) with `X-Total-Count`; filters as query parameters |
| Rate limits | Per token or device key; 429 with `Retry-After`. Public lookup endpoints are limited harder (§2, [08](08-security-pdpa.md)) |
| Language | `Accept-Language` (`ms`, `en`) selects display strings in responses; every `language` field is `ms` or `en` (REQ-14; Mandarin and Tamil removed from scope on 11 Dec 2026) |
| Audit | Every staff and admin command writes AuditLog in the same transaction (INV-10) |
| OpenAPI | The contract is published from `backend/qms-api/openapi.yaml`; this file is the human summary and must agree with it |

## 2. Authentication model

| Caller | Credential | Path prefix | Notes |
|---|---|---|---|
| Patient (PWA, SMS link, kiosk QR) | Opaque token `pt_…` as `Authorization: Bearer` or path segment; scope VISIT or APPOINTMENT; expires `TOKEN_EXPIRY` | `/public/**` | No accounts (REQ-13). Lookup endpoints without a token are rate-limited by IP and facility. |
| Companion (REQ-57) | Opaque token `pc_…` (scope COMPANION) in the path, created by the patient through API-P19 | `/public/visits/{token}` read paths | Read-only: accepted by API-P03, API-P04 and API-P07; 403 `COMPANION_READ_ONLY` on API-P05, API-P06, API-P11, API-P17 and API-P19; 404 `LINK_REVOKED` once revoked; 410 `TOKEN_EXPIRED` after `TOKEN_EXPIRY`; unknown token 401 ([08 §3](08-security-pdpa.md)). |
| Devices (kiosk, TV, door, edge) | `X-Device-Key` (per device, rotatable, hashed at rest) + facility IP allow-list | `/device/**` | A device sees only its stations' data. |
| Staff (Vaadin 7 screens, temporary staff-web) | JWT issued by QMS after CAS 3.6 ticket validation (API-S19); roles COUNTER, CLINIC, PHARMACY, LAB (since 11 Dec 2026, REQ-61), ADMIN, MANAGEMENT; `station_ids` claim | `/staff/**`, `/admin/**` | Skeleton uses API-S20 dev login ([ADR-0009](../adr/0009-cas-to-internal-jwt.md)). |
| HIS server (qms-client inside HIS) | Client-credentials service account + IP allow-list to the HIS server; the acting staff identity travels in `X-Acting-User` from the CAS session and is written to the audit log | `/staff/**` | REQ-35. |
| his-adapter, notification-worker | Internal mTLS / client credentials | `/integration/**`, RabbitMQ | Not exposed through the public gateway. |

## 3. Public endpoints (patient)

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-P01 | `POST /public/appointments/lookup` | Poster-QR self check-in, step 1 (REQ-05, SCR-10): the poster's location and code plus the MRN or IC the patient typed | `{location_code, poster_code, mrn \| ic, language}` → `{lookup_token(APPOINTMENT, same day), patient{masked_name}, appointments_today[], eligible, opens_at, already_checked_in, tracker_token?, priority_category, series, redirect, declarable_categories[], location{code, name_ms, name_en, self_payment}}`; 403 wrong poster code; 404 none today; 429 after 5 failed attempts per IP per hour | ★ |
| API-P02 | `POST /public/check-in` | Check in with an appointment token or kiosk QR payload (REQ-03, REQ-05) | `{token \| qr_payload, presence, language}` → `201 {visit_id, ticket, tracker_token, journey[]}`; 409 already checked in (returns existing tracker token); 425 before window `{opens_at}` (EC-14) | ★ |
| API-P03 | `GET /public/visits/{token}` | Tracker snapshot (REQ-07); VISIT or COMPANION token; `group` (tickets and statuses, REQ-62) for the patient's own token only | → `{ticket, status, current{station, position, ahead, estimate_min, estimate_range{low, high}, estimate_source, estimate_confidence, now_calling, late}, journey[{station, status, times}], presence, notifications{push_subscribed}, role, lab?}`; `late` true when the late-arrival rule applied (REQ-51); `role` ∈ {`patient`, `companion`} (REQ-57): with a companion token the patient block carries the masked name only and `age`, `sex`, `mrn` are null. Since 11 Dec 2026 (REQ-58, [02 §7](02-queue-algorithm.md)) the estimate is a range: `estimate_range` low–high in minutes rounded to 5, `estimate_source` ∈ {`live`, `history`, `blend`}, `estimate_confidence` ∈ {`high`, `medium`, `low`}; `estimate_min` is kept and equals `low`. `lab` (REQ-61, [02 §12](02-queue-algorithm.md)) is present when the journey has a LAB step: `{stage PLANNED \| WAITING \| CALLED \| COLLECTED \| RESULT_READY, awaiting_result, fasting, service_point?, next_station?}`; never test names or results | ★ |
| API-P04 | `GET /public/visits/{token}/stream` | Tracker live updates; VISIT or COMPANION token (REQ-57) | SSE: EV-09, EV-10, EV-11, EV-13 | ★ |
| API-P05 | `POST /public/visits/{token}/presence` | *I'm here* / *Wait elsewhere* (REQ-08); the station's virtual-queue hold is re-evaluated ([02 §4](02-queue-algorithm.md)) | `{presence: PHYSICAL \| VIRTUAL}` → 200 `{visit_id, presence}` | ★ |
| API-P06 | `POST /public/visits/{token}/on-my-way` | Acknowledge a call (REQ-09) | → 200; `on_my_way_at` on the staff row | ★ |
| API-P07 | `GET /public/push/config`, `POST` / `DELETE /public/visits/{token}/push-subscription` | Web Push (REQ-36): the VAPID public key, then register or refresh the browser's subscription (at most 5 per visit), or switch it off | `{endpoint, keys{p256dh, auth}, language}` → 201 (new) / 200 (refreshed) `{subscription_id}`; DELETE `{endpoint}` → 204. Also accepts a COMPANION token (REQ-57): the subscription is stored with `companion_token_id`, counts towards the same 5 per visit, opens the companion's link when tapped, and a companion's DELETE removes only its own subscriptions | ★ |
| API-P08 | `GET /public/appointments/{token}` | *My appointments* (REQ-06) | → `[{date, items[{time, station, status}], confirmation, check_in_opens_at}]` | Pilot |
| API-P09 | `POST /public/appointments/{token}/confirm` | *I will attend* (REQ-02) | → 200 | Pilot |
| API-P10 | `POST /public/appointments/{token}/reschedule-request` | *Request a new date* (REQ-02) | `{reason?}` → 202; HIS staff act in HIS | Pilot |
| API-P11 | `POST /public/visits/{token}/feedback` | Rating after the visit (REQ-10) | `{score 1–5, comment?}` → 201; 409 `FEEDBACK_EXISTS` (one per visit) | ★ |
| API-P12 | `GET /public/tickets?facility&station&number` | *Find my ticket* (REQ-11): queue position only | → `{ticket, station, status, ahead, estimate_min}`; never a token or name | Pilot |
| API-P13 | `GET /public/payments/{intentId}`, `GET …/return` | Payment state for the phone (never patient data); the return lands on the tracker once a number exists | → `{intent_id, state, amount, exempt, receipt_no}`; return → 302 | ★ |
| API-P16 | `POST /public/tickets/recover` | Restore a lost tracker link | `{facility, station, number, ic_last4 \| mrn}` → `{tracker_token}`; 5 attempts per hour per IP ([08](08-security-pdpa.md)) | Pilot |
| API-P14 | `GET /public/facilities` | Directory (REQ-12) | → `[{code, name, type, services[], hours, phone, map_url}]` | Later |
| API-P15 | `POST /public/self-checkin` | Poster-QR self check-in, step 2 (REQ-05, REQ-41): check in, paying on the phone where the location collects the fee ([13](13-self-payment.md)) | `{lookup_token, location_code, poster_code, language, declared_categories[]}` → 202 `{payment{intent_id, state, amount, pay_url, …}}` while the patient pays (the phone opens `pay_url`; API-P13 `/return` lands on the tracker), 201 `{payment, visit_id, ticket, journey[], tracker_token, tracker_url, series}` when exempt or when the location does not collect the fee; 409 `COUNTER_REQUIRED` / `ALREADY_CHECKED_IN` / `REDIRECT`; 425 before window | ★ |
| API-P17 | `POST` / `DELETE /public/visits/{token}/reminder-subscription` | "Remind me about future appointments" (REQ-54, [07 §8](07-notifications.md)): register this browser's push subscription against the visit's **patient**, not the visit, so the day-before reminder can reach it before the next visit exists (at most 5 per patient, one per patient and endpoint); or switch reminders off on this browser. VISIT token | `{endpoint, keys{p256dh, auth}, language}` → 201 (new) / 200 (refreshed) `{subscription_id, reminders: true, language}`; 409 `TOO_MANY_SUBSCRIPTIONS`; DELETE `{endpoint}` → 204 whether or not it was registered. No response ever contains the patient id, visit id or MRN | ★ (built 11 Dec) |
| API-P18 | `GET` / `POST /public/location-check-in/{token}` | Phone check-in by location (REQ-56, [08 §4](08-security-pdpa.md)). `{token}` is the poster lookup token `pa_…` from API-P01 or the tracker token of today's PLANNED visit. **GET** → `{enabled, eligible, opens_at, already_checked_in, radius_m, max_accuracy_m, self_payment}` (never the facility centre). **POST** checks, in this order: rate limit (the API-P01 limiter per address, `LOOKUP_ATTEMPTS`; an attempt outside the geofence, a bad token or a wrong poster code counts, a low-accuracy fix does not); token and poster code; 409 `GEOFENCE_DISABLED` while the facility switch is off; the API-P15 checks (409 `ALREADY_CHECKED_IN`, 404 `NOT_FOUND`, 425 `BEFORE_WINDOW`, 409 `COUNTER_REQUIRED`); 422 `LOW_ACCURACY` `{accuracy_m, max_accuracy_m}` when `accuracy_m` > `GEOFENCE_MAX_ACCURACY_M`; inside when the haversine distance to the centre ≤ radius + `accuracy_m`, else 403 `OUTSIDE_GEOFENCE` `{distance_m (rounded to 10 m), radius_m}`. Every attempt that reaches the distance check writes a LocationCheck row; the coordinates are never stored or logged | `{latitude, longitude, accuracy_m, language, declared_categories[], location_code?, poster_code?}` → as API-P15: 201 `{visit_id, ticket, journey[], tracker_token, tracker_url, series, payment?}`, or 202 `{payment{intent_id, state, amount, pay_url, …}}` while the patient pays | ★ (built 11 Dec) |
| API-P19 | `POST` / `GET /public/visits/{token}/companions`, `DELETE /public/visits/{token}/companions/{companionId}` | Companion links (REQ-57, [08 §3](08-security-pdpa.md)); VISIT token only. **Create** → 201 `{companion_id, share_url, created_at, expires_at, companion_max}` (the share URL is returned once, only its hash is stored); 409 `TOO_MANY_COMPANIONS` beyond `COMPANION_MAX` unrevoked links; 409 `VISIT_COMPLETED` once the visit has ended. **List** → `{companion_max, active, items[{companion_id, created_at, expires_at, revoked_at, active, push_subscribed}]}`, oldest first, revoked and expired links listed as inactive, never the URL. **Revoke** → 204, idempotent; the link then answers 404 `LINK_REVOKED` and its push subscriptions are deleted; 404 for a link of another visit. Audited `companion.create` / `companion.revoke` with the visit id and link id | — → as described | ★ (built 11 Dec) |
| API-P20 | `GET /public/visits/{token}/group` | Family group with a tracker token per member, so one phone switches between the children's tickets (REQ-62, [02 §13](02-queue-algorithm.md)); VISIT token only | → `{group_id, size, max, members[{visit_id, ticket, status, tracker_token, current}]}`; 403 `COMPANION_READ_ONLY` on a companion link; 404 without a group. `group_token` is accepted by API-D02, API-D10 and API-P15 | ★ (built 11 Dec 2026) |

## 4. Device endpoints

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-D01 | `POST /device/kiosk/identify` | Read MyKad, QR or typed MRN (REQ-03) | `{mykad{ic, name} \| qr_payload \| mrn}` → `{patient{masked_name, mrn}, appointments_today[], eligible, opens_at?, priority_flags}` | ★ (mrn, qr) |
| API-D02 | `POST /device/kiosk/check-in` | Create the Visit from the kiosk; `group_token` joins the first family member's group and the response carries `group` (REQ-62) | `{identify_ref, language, print: bool}` → `201 {visit_id, ticket, journey[], tracker_url, print_payload}`; 409 / 425 as API-P02 | ★ |
| API-D03 | `POST /device/kiosk/send-link` | *Send link to phone* | `{visit_id, phone?}` → 202 (SMS via notification-worker) | Pilot |
| API-D04 | `GET /device/displays/{deviceId}/stream` | TV live feed (REQ-25) | SSE: EV-01, EV-02, EV-03, EV-04, EV-07, EV-08, EV-12, EV-13 for the device's stations | ★ |
| API-D05 | `GET /device/displays/{deviceId}/snapshot` | TV polling fallback (5–10 s) | → `{now_calling[], recent[], stations[]}` | ★ |
| API-D06 | `GET /device/doors/{servicePointId}/stream` | Door display (REQ-26) | SSE: EV-03, EV-04, EV-05, EV-06, EV-13, EV-15, EV-16 | ★ |
| API-D07 | `GET /device/doors/{servicePointId}/snapshot` | Door polling fallback | → `{current, next[3], service_point, paused, paused_at, pause_reason}`; `paused` true while the room is on break (REQ-44, built 11 Dec 2026) | ★ |
| API-D08 | `GET /device/audio/clips/{clipId}` | Announcement clips for the edge cache (REQ-25) | → audio/ogg | Pilot |
| API-D09 | `POST /device/heartbeat` | Device status for the monitor, every 60 s; online for 90 s after | `{version, online_since, errors[]}` → 200 `{device_id, server_time, status}` | ★ |
| API-D10 | `POST /device/kiosk/self-checkin` | Self-check-in with payment (REQ-39..41, [13](13-self-payment.md)): HIS-01 opens the encounter; fee zero → number; else the iPayment page | `{identify_ref, language, declared_categories[]}` → `201 {payment, visit_id, ticket, journey[], tracker_token, tracker_url, issued_at, series}` or `202 {payment{intent_id, state, amount, pay_url, qr_payload, expires_at}}`; 409 `ALREADY_CHECKED_IN` / `COUNTER_REQUIRED` / `SELF_PAYMENT_OFF`; 425 | ★ (mock HIS, mock iPayment) |
| API-D11 | `GET /device/kiosk/payments/{intentId}` | Poll while the patient pays; re-queries the gateway | → as API-D10 | ★ |
| API-D12 | `POST /device/kiosk/payments/{intentId}/cancel` | The patient gives up at the kiosk | → as API-D10 | ★ |
| API-X01 | `POST /payments/ipayment/callback` | iPayment's signed notification; `X-IPayment-Signature` = HMAC-SHA256 of the body; confirmed by a status re-query before HIS-02 | → `{received, state}`; 403 bad signature | ★ (mock) |

Display payloads obey INV-9: ticket number, station, service point, language codes; nothing else.

## 5. Staff and admin endpoints

### 5.1 Session

| Id | Method & path | Purpose | Skeleton |
|---|---|---|---|
| API-S19 | `POST /auth/cas` | Exchange a CAS 3.6 service ticket for a QMS JWT (REQ-24) | Pilot |
| API-S20 | `POST /auth/dev-login` | Local development login; disabled outside `dev` profile | ★ |
| API-S18 | `GET /staff/me` | Identity, roles, stations | ★ |

### 5.2 Queue commands

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-S01 | `GET /staff/stations/{stationId}/queue` | Ordered queue with eligibility, labels, journey (REQ-21) | → `{station{…, expected_wait?}, counts{waiting, called, done, no_show, priority}, entries[{entry_id, ticket, patient{masked_name \| name, age, sex, mrn}, category, status, eligible, reason?, appointment_at, waiting_min, journey[], pharmacy_stage?, late, late_min?, requeue_count}]}`; `late` / `late_min` from the late-arrival rule (REQ-51), `requeue_count` from the automatic no-show rule (REQ-50). Since 11 Dec 2026 (REQ-58) `station.expected_wait` = `{ahead, estimate_min, range{low, high}, source, confidence, active_points}` for the **last eligible entry** in the order (absent when the order is empty); `active_points` counts points open and not on break ([02 §7](02-queue-algorithm.md)) | ★ |
| API-S02 | `GET /staff/stations/{stationId}/stream` | Live queue (Vaadin @Push or staff-web) | SSE: EV-01..EV-07, EV-12, EV-13, EV-14, EV-15, EV-16, EV-17, EV-18; EV-19 at LAB stations only | ★ |
| API-S03 | `POST /staff/service-points/{spId}/call-next` | Call the first eligible entry ([02 §6](02-queue-algorithm.md)) | → `200 {entry}`; 204 none eligible; 409 service point busy; 409 `SERVICE_POINT_PAUSED` while the point is on break (REQ-44) | ★ |
| API-S04 | `POST /staff/entries/{entryId}/recall` | Recall | → `{entry}`; 409 `MAX_CALLS` reached unless `override: true` (role) | ★ |
| API-S05 | `POST /staff/entries/{entryId}/skip` | Skip | → `{entry}` | ★ |
| API-S06 | `POST /staff/entries/{entryId}/no-show` | Mark no-show | → `{entry}` | ★ |
| API-S07 | `POST /staff/entries/{entryId}/serve-start` | Start serving | → `{entry}` | ★ |
| API-S08 | `POST /staff/entries/{entryId}/serve-complete` | Done; journey advances ([03 §4](03-journey-rules.md)) | → `{entry, next_step?}` | ★ |
| API-S09 | `POST /staff/entries/{entryId}/transfer` | Transfer to another station (EC-08): the entry becomes TRANSFERRED, its step SKIPPED, a STAFF step at the target is ACTIVE at once | `{target_station_id, keep_position: bool}` → `{new_entry}`; 409 `STATION_CLOSED` / `STATE_CONFLICT` | ★ |
| API-S10 | `POST /staff/visits/{visitId}/mark-urgent` | Doctor's order: U ordering (REQ-18, EC-19) | `{reason}` → 200 `{visit_id, urgent}`; role CLINIC (403 otherwise); audited | ★ |
| API-S21 | `POST /staff/visits/{visitId}/category` | Change the visit's priority category, e.g. to STANDARD when no card is shown (EC-23); number and series stay, WAITING entries take the new weight | `{category, reason}` → `{visit_id, ticket, series, category}`; operator of a live entry's station or ADMIN | ★ (built 9 Dec) |
| API-S22 | `POST /staff/stations/{stationId}/arrivals` | Record the arrival from the ticket QR scanned at the counter, or a typed ticket number (REQ-43, [02 §10](02-queue-algorithm.md)); idempotent | `{qr_payload}` → `200 {entry, first_arrival, arrived_at, position{ahead, estimate_min}}`; 404 unknown; 409 `NOT_AT_STATION` / `NOT_CHECKED_IN` / `VISIT_COMPLETED`; 410 expired | ★ |
| API-S23 | `POST /staff/service-points/{spId}/pause` | Room or counter on break, "Rehat" (REQ-44, [02 §6](02-queue-algorithm.md)); same operate check as API-S03; `Idempotency-Key`; idempotent (a second pause keeps the first time); audited `service_point.pause`; EV-15 | `{reason?}` (at most 120 characters) → `200 {service_point}` (ServicePointState: `id, label, station_id, status, paused, paused_at, paused_by, pause_reason`); 403 not an operator; 409 `SERVICE_POINT_BUSY` while a patient is called or being served there (EC-35) | ★ (built 11 Dec) |
| API-S24 | `POST /staff/service-points/{spId}/resume` | End the break, "Sambung"; idempotent; audited `service_point.resume`; EV-16 | → `200 {service_point}`; 403 not an operator | ★ (built 11 Dec) |
| API-S25 | `GET /staff/service-points/{spId}/next-preview` | The entry call-next would pick now (REQ-45): same selector as API-S03 (`QueueQueries.orderedEligibleFor`), no side effects | → `200 {service_point, next: QueueEntryView \| null, at}`; 403 if the user cannot operate the station | ★ (built 11 Dec) |
| API-S26 | `GET /staff/stations/{stationId}/capacity-alerts` | The station's active capacity alerts for the call panel banner (REQ-52, [02 §11](02-queue-algorithm.md)); live changes come as EV-17 / EV-18 on API-S02 | → `200 [{alert_id, station{id, name_ms, name_en}, kind WAIT \| QUEUE_LENGTH, value, peak_value, threshold, raised_at, active}]` (empty when none); 403 if the user cannot operate the station | ★ (built 11 Dec) |
| API-S27 | `GET /staff/lab/stations/{stationId}/board` | Lab console board (REQ-61, [02 §12](02-queue-algorithm.md)): the station's live entries grouped, plus today's collected orders as cards; `Accept-Language` picks station names. Calling, recall, skip and no-show at the collection counters are API-S03..S06 on the station's own service points; live changes come as EV-02 and EV-19 on API-S02 | → `200 {station (as API-S01, with expected_wait), counts{waiting, called, collected, result_ready}, waiting[], called[], missed[] (each `{entry: QueueEntryView, lab}`), collected[], result_ready[] (each `{visit_id, ticket, patient, lab}`, one card per patient, newest first), fasting_priority_until, updated_at}`; `lab` = `{tests[] (names), fasting, priority ROUTINE \| URGENT, wait_for_result, placement, collected_at, result_ready_at, fasting_priority}`; 404 when the station is not of type LAB; 403 if the user cannot operate the station | ★ (built 11 Dec) |
| API-S28 | `POST /staff/lab/entries/{entryId}/collected` | "Sampel diambil" (REQ-61): records the collection on the patient's open lab orders at the station and completes the lab entry (serve-start first when it was only called), so the journey advances or holds the clinic for the result ([03 §4](03-journey-rules.md)); `Idempotency-Key`; audited `lab.collected`; EV-19 (COLLECTED) | → `200 {entry, lab, next_step?}` (`next_step` = the step now ACTIVE, if any); 409 `STATE_CONFLICT` unless the entry is CALLED or SERVING; 404 for an entry outside a LAB station; 403 if the user cannot operate the station | ★ (built 11 Dec) |
| API-S17 | `POST /staff/pharmacy/entries/{entryId}/stage` | Screening → Preparation → Ready (REQ-23) | `{stage}` → `{entry}`; READY makes the entry eligible | ★ |

Pharmacy counters call API-S03 on their own service point; only READY entries are eligible. Lab counters do the same; the fasting weight of [02 §12](02-queue-algorithm.md) is applied server-side.

### 5.3 Counter

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-S11 | `POST /staff/visits` | Counter check-in, early entry or walk-in (REQ-04, REQ-22); the counter's location decides the series | `{mrn \| ic, priority_category?, first_station_id?, walk_in: bool, allow_early: bool, presence?, language?, series_override?}` → `201` CheckInResponse with `print_payload`; 409 `ALREADY_CHECKED_IN`; roles COUNTER or CLINIC. `companion_phone` moves to API-S15 | ★ |
| API-S12 | `GET /staff/visits?q=&station=&status=&category=&language=` | Patients-in-hospital grid (SCR-12) | → up to 200 rows `{visit_id, ticket, series, status, priority_category, urgent, patient, current_station, entry_status, waiting_min, presence, opened_at, journey[]}`, newest first; `q` matches ticket, MRN or name | ★ |
| API-S13 | `POST /staff/visits/{visitId}/steps` | Add a STAFF step to the journey (EC-03, EC-08): NEXT is activated as soon as the current station is done, LAST waits for everything | `{station_id, position: NEXT \| LAST}` → `{visit_id, journey[]}`; 409 `STEP_EXISTS` / `STATION_CLOSED` | ★ |
| API-S14 | `POST /staff/visits/{visitId}/allow-early` | Activate before the window (REQ-05, EC-14): a PLANNED visit is checked in by the counter; a checked-in one has its next step released | → `{visit_id, journey[]}` | ★ |
| API-S15 | `POST /staff/visits/{visitId}/send-link` | Send or resend the tracker SMS | `{phone?}` → 202 | Pilot |
| API-S16 | `POST /staff/entries/{entryId}/print` | Ticket print payload | → `{ticket, journey[], qr_url, issued_at}` | Pilot |

### 5.4 Admin (role ADMIN; MANAGEMENT for reads of KPI and reports)

| Id | Method & path | Purpose | Skeleton |
|---|---|---|---|
| API-A01 | `GET/POST/PUT /admin/facilities[/{id}]` | Facility config | Pilot (seeded) |
| API-A02 | `GET /admin/stations`, `PUT /admin/stations/{id}/service-points/{sp}` (label, open/closed, implicit serve-start, series the point calls); create in the pilot | Stations and service points (REQ-28, REQ-38) | ★ (built 8 Dec) |
| API-A03 | `GET /admin/rules`, `PUT /admin/rules/{id}` (active, priority, config, note) | Journey rules incl. FIRST ([03](03-journey-rules.md)) | ★ (built 8 Dec) |
| API-A04 | `GET /admin/priority-categories`, `PUT /admin/priority-categories/{code}` | Category rules and weights (REQ-18, [02 §8.5](02-queue-algorithm.md)) | ★ (built 8 Dec) |
| API-A05 | `GET /admin/notifications?visit_id=&limit=`; later `GET/PUT …/{channels \| schedules \| templates}` | Delivery log of the last 24 h or one visit (★); channel, schedule and template settings (REQ-29) | Pilot |
| API-A06 | `GET/POST/PUT /admin/devices[/{id}]`, `POST /admin/devices/{id}/rotate-key` | Device registry: list with the online flag, create (key shown once), update label/stations/service point/location/IP/status, rotate the key (old one stops at once); ADMIN | ★ |
| API-A07 | `GET /admin/integration/messages?type=&direction=&status=` | Message log (REQ-30) | Pilot |
| API-A08 | `POST /admin/integration/messages/{id}/retry` | Retry a failed message | Pilot |
| API-A09 | `GET /admin/integration/health` | Connection, counts, DLQ size | ★ |
| API-A10 | `GET /admin/kpi/summary?date=&department=` | Tiles: check-ins, in hospital, done, no-show %, door-to-doctor, pharmacy TAT, satisfaction, push/SMS share (REQ-31) | ★ |
| API-A11 | `GET /admin/kpi/stations?date=` | Per-station waiting, median, P90, status | Pilot |
| API-A12 | `GET /admin/kpi/heatmap?week=` | Check-ins per hour per weekday | Pilot |
| API-A13 | `GET /admin/reports/{type}?from=&to=&department=&format=pdf \| xlsx` | Seven report types (REQ-32). **Built type `satisfaction`** (REQ-53, SCR-17): `GET /admin/reports/satisfaction?from=&to=&format=json \| csv`, dates `YYYY-MM-DD`, default the last 7 days including today, at most 366 days; per station per day `count`, `average`, `distribution` 1–5 and `response_rate` = ratings ÷ COMPLETED visits served at that station that day (a rating counts for every station where the visit was served), plus facility totals and a per-day trend counting each visit once; `csv` is a download (`laporan-kepuasan-{from}-{to}.csv`, UTF-8 with BOM, text cells starting with `=`, `+`, `-` or `@` prefixed with an apostrophe against formula injection); 400 bad range or format; ADMIN or MANAGEMENT | Pilot; satisfaction ★ (built 11 Dec) |
| API-A14 | `GET/POST/PUT/DELETE /admin/reports/schedules[/{id}]` | Scheduled email | Pilot |
| API-A15 | `GET /admin/audit?actor=&action=&from=&to=&limit=` | Audit trail (REQ-24), newest first; `action` is a prefix (e.g. `queue.`), default window 7 days, up to 500 rows; ADMIN or MANAGEMENT | ★ |
| API-A16 | `GET /admin/config` (everything below in one read), `GET /admin/issuing-locations`, `PUT /admin/issuing-locations/{code}`, `PUT /admin/facility` (default location, ticket scope) | Issuing locations (REQ-38) | ★ (built 8 Dec) |
| API-A17 | `GET /admin/ticket-series`, `PUT /admin/ticket-series/{code}` | Ticket series: names, counters text, digits, FIFO or weighted (REQ-38) | ★ (built 8 Dec) |
| API-A18 | `GET/POST /admin/ticket-series-rules`, `PUT/DELETE /admin/ticket-series-rules/{id}` | Series rules: CATEGORY, DEPARTMENT, REDIRECT, DEFAULT ([02 §8.2](02-queue-algorithm.md)) | ★ (built 8 Dec) |
| API-A19 | `POST /admin/ticket-series/preview` | Which series a patient (MRN) or a category and department would get | ★ (built 8 Dec) |
| API-A20 | `PUT /admin/stations/{stationId}` | Station switch `arrival_required` (REQ-43), `waiting_capacity`, and the queue rules (REQ-50, REQ-51, [02 §6.1, §6.2](02-queue-algorithm.md)); ADMIN, audited. Omitted fields stay unchanged; `auto_no_show_after_calls` 1–10 or 0 = back to `MAX_CALLS`; `late_arrival_min` 1–480 or 0 = rule off | `{arrival_required?, waiting_capacity?, auto_no_show_enabled?, auto_no_show_after_calls?, auto_requeue_once?, late_arrival_min?}` → station view, which also carries the queue-rule fields and read-only `max_calls`, `call_timeout_min`; 400 out of range | ★ (queue rules built 11 Dec) |
| API-A21 | `GET /admin/issuing-locations/{code}/poster` | The poster QR of a location (SCR-10): patient-app URL `/daftar?lokasi=…&kod=…` with a poster code derived from the server secret (no column; rotating the secret voids every poster) | → `{location_code, poster_code, url, qr_payload}` | ★ |

| API-A22 | `GET /admin/capacity-alerts?from=&to=`, `GET /admin/capacity-alerts/thresholds`, `PUT /admin/capacity-alerts/thresholds/{stationId}` | Station capacity alerts (REQ-52, [02 §11](02-queue-algorithm.md)): active alerts and the history raised in [`from`, `to`) (ISO instants, default the last 7 days, newest first, up to 500) as `{active[], history[], from, to}`; thresholds per station with the current longest wait and waiting count; set `{wait_alert_minutes, queue_length_alert}` (1–1440 and 1–10000; 0 or null = off), audited `config.station.capacity_alert`, re-evaluated at once. Reads ADMIN or MANAGEMENT; PUT ADMIN | ★ (built 11 Dec) |
| API-A23 | `POST /admin/reminders/run?date=&ignore_quiet_hours=`, `GET /admin/reminders?date=` | Day-before appointment reminders (REQ-54, [07 §8](07-notifications.md)). **Run** the job for `date` (default tomorrow) now: ADMIN only, audited `notification.reminders.run`; → `{service_date, patients, sent, already_sent, not_planned, reminder_ids[]}`; 400 `VALIDATION` for a past date; 409 `REMINDERS_DISABLED` while the facility switch is off; 409 `QUIET_HOURS` inside `QUIET_HOURS` unless `ignore_quiet_hours=true`. **List** what was sent for `date` (default tomorrow), ADMIN or MANAGEMENT: `[{id, service_date, appointment_time, appointment_count, station{id, name_ms, name_en}, location_code, link_kind, subscriptions, triggered_by, created_at, outcomes[{channel, status, detail, at}]}]`; no name, MRN or patient id | ★ (built 11 Dec) |
| API-A24 | `GET` / `PUT /admin/facility/geofence` | Phone check-in by location (REQ-56): the facility centre, radius and switch. Read ADMIN or MANAGEMENT → `{facility, enabled, latitude, longitude, radius_m, default_radius_m, max_accuracy_m, min_radius_m, max_radius_m}`; PUT ADMIN `{enabled?, latitude?, longitude?, radius_m?}` (omitted fields unchanged) → the same view; 400 `VALIDATION` for a latitude outside −90..90, a longitude outside −180..180, a radius outside 50–2000 m, or switching on without a centre; audited `config.facility.geofence` | ★ (built 11 Dec) |
| API-A25 | `GET /admin/wait-profile?station=&dow=` | Historical wait profile (REQ-58, [02 §7.1](02-queue-algorithm.md)): the StationWaitProfile rows, all stations and days when the filters are absent; ADMIN or MANAGEMENT | → `200 {window_from, window_to, built_at, history_weeks, rows[{station_id, dow, hour, samples, days, service_median_min, service_p80_min, wait_samples, wait_median_min, wait_p80_min, throughput_per_hour, open_points}]}` (`window_*` and `built_at` null before the first build); 400 `VALIDATION` for `dow` outside 1..7 | ★ (built 11 Dec) |
| API-A26 | `POST /admin/wait-profile/rebuild` | Rebuild the wait profile now from the `PREDICTION_HISTORY_WEEKS` weeks before today (the nightly job does the same); replaces every row and refreshes the prediction cache; ADMIN only, audited `queue.wait_profile.rebuild` with the row and station counts | → `200 {window_from, window_to, history_weeks, stations, rows, built_at}`; 403 for other roles | ★ (built 11 Dec) |

### 5.5 Integration

| Id | Method & path | Purpose | Skeleton |
|---|---|---|---|
| API-I01 | `GET /integration/health` | Liveness for the adapter and gateway | ★ |
| API-I02 | `GET /integration/push-subscriptions?visit_id=` | The notification-worker reads a visit's subscriptions (endpoint, keys, language, tracker URL; no identity); `X-Integration-Key`. Since 11 Dec 2026 each row carries `companion: boolean` (registered through a companion link, REQ-57), so the worker can word VISIT_DONE for a companion without the rating invitation ([07 §7](07-notifications.md)) | ★ |
| API-I03 | `POST /integration/notifications` | The worker reports one delivery outcome `{visit_id \| reminder_id, kind, channel, status SENT \| FAILED \| GONE \| SUPPRESSED, subscription_id, detail}`; GONE removes the subscription, five FAILED in a row remove it. Since 11 Dec 2026 an appointment reminder reports `reminder_id` instead of `visit_id` (REQ-54); the subscription is then the patient-level one (API-P17), and SENT updates its `last_used_at` | ★ |
| API-I04 | `GET /integration/reminder-subscriptions?reminder_id=` | The notification-worker reads the patient-level subscriptions an appointment reminder goes to (REQ-54): `[{id, endpoint, p256dh, auth, language}]`, no patient id; `X-Integration-Key`; 404 unknown reminder | ★ (built 11 Dec) |

HIS events enter and leave `qms-core` over RabbitMQ topics (MSG-nn in [05](05-his-integration.md)), not REST ([ADR-0004](../adr/0004-his-events-via-rabbitmq-canonical-contract.md)).

## 6. Server-Sent Events

All streams: `Content-Type: text/event-stream`; each event has `id` = OutboxEvent `seq` (INV-11), `event` = type below, `data` = JSON. Clients reconnect with `Last-Event-ID` and receive every event since; a gap larger than the retained window (24 h) yields one EV-01 snapshot first. Heartbeat every 15 s. Polling fallbacks (API-D05, API-D07, API-P03) return the same shapes.

| Id | Event | Audience | Payload |
|---|---|---|---|
| EV-01 | `queue.snapshot` | staff, TV | `{station_id, entries[{ticket, status, category, eligible}], now_calling[], updated_at}` |
| EV-02 | `queue.updated` | staff, TV | `{station_id, counts, order[ticket]}` |
| EV-03 | `entry.called` | staff, TV, door | `{entry_id?, ticket, station_id, service_point{id, label}, call_count, at}` (no `entry_id` to devices) |
| EV-04 | `entry.recalled` | staff, TV, door | as EV-03 |
| EV-05 | `entry.serving` | staff, door | `{ticket, service_point, at}` |
| EV-06 | `entry.done` | staff, door | `{ticket, service_point, at}` |
| EV-07 | `entry.no_show` | staff, TV | `{ticket, station_id, at}` |
| EV-08 | `display.announce` | TV, edge | `{ticket, service_point_label, station_name{ms,en}, clip_ids[]}`; the TV announcer (REQ-55, [07 §9](07-notifications.md)) builds the sentence from `ticket` and `service_point_label` and does not use `clip_ids` yet |
| EV-09 | `tracker.position` | patient | `{station, ahead, estimate_min, estimate_range{low, high}, estimate_source, estimate_confidence, now_calling, held: bool, late: bool, journey[], entry_status?, lab_stage?}`; the estimate fields as API-P03 (REQ-58); `lab_stage` COLLECTED or RESULT_READY with `entry_status` DONE when the lab step finished and nothing is live yet, so the tracker reloads its snapshot (REQ-61) |
| EV-10 | `tracker.called` | patient | `{ticket, service_point_label, station_name, directions_url?}` |
| EV-11 | `tracker.done` | patient | `{summary[{station, start, end}], total_min, next_appointment?, feedback_url}` |
| EV-12 | `station.status` | staff, TV | `{station_id, status, occupancy, virtual_hold: bool}` |
| EV-13 | `heartbeat` | all | `{at}` |
| EV-14 | `entry.arrived` | staff | `{entry_id, ticket, station_id, arrived_at, at}` (REQ-43) |
| EV-15 | `service_point.paused` | staff, door | `{station_id, service_point{id, label}, paused, paused_at, reason, at}`; no staff id (REQ-44, API-S23) |
| EV-16 | `service_point.resumed` | staff, door | as EV-15, with `paused` false (API-S24) |
| EV-17 | `station.alert_raised` | staff | `{alert_id, station_id, station_name{ms,en}, kind WAIT \| QUEUE_LENGTH, value, threshold, active: true, raised_at, at}` (REQ-52, [02 §11](02-queue-algorithm.md)) |
| EV-18 | `station.alert_cleared` | staff | as EV-17, with `active` false and `cleared_at` |
| EV-19 | `lab.stage_changed` | staff (LAB stations) | `{station_id, ticket?, stage COLLECTED \| RESULT_READY, at}`; the sample was taken (API-S28 or any completion of the lab entry) or MSG-09 arrived (REQ-61, [02 §12](02-queue-algorithm.md)); no patient data |

The automatic no-show rule ([02 §6.1](02-queue-algorithm.md)) re-uses existing events: a re-queue sends `entry.skipped` (with `requeued` true) and EV-02 to the station's staff stream; a release sends EV-07.

## 7. Error codes

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION` | Body or query invalid; `errors[]` lists fields |
| 401 | `UNAUTHENTICATED` | Missing or invalid token, key or JWT |
| 409 | `GROUP_FULL`, `GROUP_CLOSED`, `GROUP_SAME_PATIENT` | Family group (REQ-62): a fifth member; the first member's visit is closed or not today's; the same patient as the first ticket |
| 403 | `FORBIDDEN` | Role or station not permitted; a companion link scanned at the counter (API-S22) |
| 403 | `COMPANION_READ_ONLY` | A companion token on an endpoint that acts for the patient (REQ-57) |
| 403 | `OUTSIDE_GEOFENCE` | API-P18 location outside the geofence; `distance_m`, `radius_m` in body |
| 404 | `NOT_FOUND` | Unknown id, or no appointment today (API-P01) |
| 404 | `LINK_REVOKED` | Companion link revoked by the patient (API-P19) |
| 409 | `ALREADY_CHECKED_IN`, `SERVICE_POINT_BUSY`, `SERVICE_POINT_PAUSED`, `MAX_CALLS_REACHED`, `STATE_CONFLICT`, `TOO_MANY_SUBSCRIPTIONS` (API-P07, API-P17), `REMINDERS_DISABLED`, `QUIET_HOURS` (API-A23), `GEOFENCE_DISABLED` (API-P18), `TOO_MANY_COMPANIONS`, `VISIT_COMPLETED` (API-P19) | Invariant or state machine refuses the transition |
| 410 | `TOKEN_EXPIRED` | Patient token past `TOKEN_EXPIRY` or Visit terminal |
| 422 | `IDEMPOTENCY_MISMATCH`, `RULE_CYCLE`, `LOW_ACCURACY` (API-P18, `accuracy_m` and `max_accuracy_m` in body) | Semantic conflicts |
| 425 | `BEFORE_WINDOW` | Check-in before `CHECK_IN_WINDOW_MIN`; `opens_at` in body |
| 429 | `RATE_LIMITED` | With `Retry-After` |
| 503 | `STATION_CLOSED`, `DEPENDENCY_UNAVAILABLE` | Station not OPEN; outbox or Redis unavailable |

## 8. Representative payloads

```json
POST /api/v1/device/kiosk/check-in
{ "identify_ref": "idf_7f3…", "language": "ms", "print": true }

201 Created
{
  "visit_id": "7c1e…", "ticket": "A1024",
  "journey": [
    { "seq": 1, "station": { "id": "LAB-01", "name": "Makmal darah" }, "status": "ACTIVE", "hint": "Pergi sekarang" },
    { "seq": 2, "station": { "id": "CLN-ORT", "name": "Klinik Ortopedik" }, "status": "PLANNED", "appointment_at": "2026-12-08T10:00:00+08:00" },
    { "seq": 3, "station": { "id": "PHM-OP", "name": "Farmasi pesakit luar" }, "status": "PLANNED", "note": "Selepas jumpa doktor" }
  ],
  "tracker_url": "https://qms.example.gov.my/t/pt_9Kx…",
  "print_payload": { "ticket": "A1024", "qr": "https://qms.example.gov.my/t/pt_9Kx…", "issued_at": "2026-12-08T08:12:00+08:00" }
}
```

```json
POST /api/v1/staff/service-points/sp-ort-3/call-next
Idempotency-Key: 4b2d…

200 OK
{ "entry": { "entry_id": "e91…", "ticket": "P0024", "status": "CALLED", "call_count": 1,
             "patient": { "name": "AHMAD SABRI BIN YUSOF", "age": 68, "sex": "M", "mrn": "HSI10241" },
             "category": "ELDERLY", "service_point": { "id": "sp-ort-3", "label": "Room 3" }, "called_at": "2026-12-08T09:41:30+08:00" } }
```

```text
event: tracker.position
id: 184233
data: {"station":{"id":"CLN-ORT","name":"Klinik Ortopedik"},"ahead":0,"estimate_min":5,"estimate_range":{"low":5,"high":10},"estimate_source":"blend","estimate_confidence":"medium","now_calling":"P0024","held":false,"late":false,"journey":[{"station":"LAB-01","status":"DONE"},{"station":"CLN-ORT","status":"ACTIVE"},{"station":"PHM-OP","status":"PLANNED"}]}
```

---
*Requirements covered: REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-21, REQ-22, REQ-23, REQ-24 (auth), REQ-25, REQ-26, REQ-28–REQ-32 (admin surface), REQ-35, REQ-36 (subscription), REQ-44, REQ-45 (break and preview), REQ-50, REQ-51 (queue rule fields), REQ-52 (capacity alerts), REQ-53 (satisfaction report), REQ-54 (reminder subscription and job), REQ-55 (EV-08 for the announcer), REQ-56 (API-P18, API-A24), REQ-57 (API-P19, companion tokens on API-P03, API-P04, API-P07; `companion` on API-I02), REQ-58 (estimate range on API-P03, EV-09, API-S01; API-A25, API-A26), REQ-61 (API-S27, API-S28, EV-19, `lab` on API-P03).*
