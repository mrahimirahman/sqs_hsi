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
| Language | `Accept-Language` (`ms`, `en`, `zh`, `ta`) selects display strings in responses |
| Audit | Every staff and admin command writes AuditLog in the same transaction (INV-10) |
| OpenAPI | The contract is published from `backend/qms-api/openapi.yaml`; this file is the human summary and must agree with it |

## 2. Authentication model

| Caller | Credential | Path prefix | Notes |
|---|---|---|---|
| Patient (PWA, SMS link, kiosk QR) | Opaque token `pt_…` as `Authorization: Bearer` or path segment; scope VISIT or APPOINTMENT; expires `TOKEN_EXPIRY` | `/public/**` | No accounts (REQ-13). Lookup endpoints without a token are rate-limited by IP and facility. |
| Devices (kiosk, TV, door, edge) | `X-Device-Key` (per device, rotatable, hashed at rest) + facility IP allow-list | `/device/**` | A device sees only its stations' data. |
| Staff (Vaadin 7 screens, temporary staff-web) | JWT issued by QMS after CAS 3.6 ticket validation (API-S19); roles COUNTER, CLINIC, PHARMACY, ADMIN, MANAGEMENT; `station_ids` claim | `/staff/**`, `/admin/**` | Skeleton uses API-S20 dev login ([ADR-0009](../adr/0009-cas-to-internal-jwt.md)). |
| HIS server (qms-client inside HIS) | Client-credentials service account + IP allow-list to the HIS server; the acting staff identity travels in `X-Acting-User` from the CAS session and is written to the audit log | `/staff/**` | REQ-35. |
| his-adapter, notification-worker | Internal mTLS / client credentials | `/integration/**`, RabbitMQ | Not exposed through the public gateway. |

## 3. Public endpoints (patient)

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-P01 | `POST /public/appointments/lookup` | Poster-QR self check-in, step 1 (REQ-05, SCR-10): the poster's location and code plus the MRN or IC the patient typed | `{location_code, poster_code, mrn \| ic, language}` → `{lookup_token(APPOINTMENT, same day), patient{masked_name}, appointments_today[], eligible, opens_at, already_checked_in, tracker_token?, priority_category, series, redirect, declarable_categories[], location{code, name_ms, name_en, self_payment}}`; 403 wrong poster code; 404 none today; 429 after 5 failed attempts per IP per hour | ★ |
| API-P02 | `POST /public/check-in` | Check in with an appointment token or kiosk QR payload (REQ-03, REQ-05) | `{token \| qr_payload, presence, language}` → `201 {visit_id, ticket, tracker_token, journey[]}`; 409 already checked in (returns existing tracker token); 425 before window `{opens_at}` (EC-14) | ★ |
| API-P03 | `GET /public/visits/{token}` | Tracker snapshot (REQ-07) | → `{ticket, status, current{station, position, ahead, estimate_min, now_calling}, journey[{station, status, times}], presence, notifications{push_subscribed}}` | ★ |
| API-P04 | `GET /public/visits/{token}/stream` | Tracker live updates | SSE: EV-09, EV-10, EV-11, EV-13 | ★ |
| API-P05 | `POST /public/visits/{token}/presence` | *I'm here* / *Wait elsewhere* (REQ-08); the station's virtual-queue hold is re-evaluated ([02 §4](02-queue-algorithm.md)) | `{presence: PHYSICAL \| VIRTUAL}` → 200 `{visit_id, presence}` | ★ |
| API-P06 | `POST /public/visits/{token}/on-my-way` | Acknowledge a call (REQ-09) | → 200; `on_my_way_at` on the staff row | ★ |
| API-P07 | `GET /public/push/config`, `POST` / `DELETE /public/visits/{token}/push-subscription` | Web Push (REQ-36): the VAPID public key, then register or refresh the browser's subscription (at most 5 per visit), or switch it off | `{endpoint, keys{p256dh, auth}, language}` → 201 (new) / 200 (refreshed) `{subscription_id}`; DELETE `{endpoint}` → 204 | ★ |
| API-P08 | `GET /public/appointments/{token}` | *My appointments* (REQ-06) | → `[{date, items[{time, station, status}], confirmation, check_in_opens_at}]` | Pilot |
| API-P09 | `POST /public/appointments/{token}/confirm` | *I will attend* (REQ-02) | → 200 | Pilot |
| API-P10 | `POST /public/appointments/{token}/reschedule-request` | *Request a new date* (REQ-02) | `{reason?}` → 202; HIS staff act in HIS | Pilot |
| API-P11 | `POST /public/visits/{token}/feedback` | Rating after the visit (REQ-10) | `{score 1–5, comment?}` → 201; 409 `FEEDBACK_EXISTS` (one per visit) | ★ |
| API-P12 | `GET /public/tickets?facility&station&number` | *Find my ticket* (REQ-11): queue position only | → `{ticket, station, status, ahead, estimate_min}`; never a token or name | Pilot |
| API-P13 | `GET /public/payments/{intentId}`, `GET …/return` | Payment state for the phone (never patient data); the return lands on the tracker once a number exists | → `{intent_id, state, amount, exempt, receipt_no}`; return → 302 | ★ |
| API-P16 | `POST /public/tickets/recover` | Restore a lost tracker link | `{facility, station, number, ic_last4 \| mrn}` → `{tracker_token}`; 5 attempts per hour per IP ([08](08-security-pdpa.md)) | Pilot |
| API-P14 | `GET /public/facilities` | Directory (REQ-12) | → `[{code, name, type, services[], hours, phone, map_url}]` | Later |
| API-P15 | `POST /public/self-checkin` | Poster-QR self check-in, step 2 (REQ-05, REQ-41): check in, paying on the phone where the location collects the fee ([13](13-self-payment.md)) | `{lookup_token, location_code, poster_code, language, declared_categories[]}` → 202 `{payment{intent_id, state, amount, pay_url, …}}` while the patient pays (the phone opens `pay_url`; API-P13 `/return` lands on the tracker), 201 `{payment, visit_id, ticket, journey[], tracker_token, tracker_url, series}` when exempt or when the location does not collect the fee; 409 `COUNTER_REQUIRED` / `ALREADY_CHECKED_IN` / `REDIRECT`; 425 before window | ★ |

## 4. Device endpoints

| Id | Method & path | Purpose | Request → response | Skeleton |
|---|---|---|---|---|
| API-D01 | `POST /device/kiosk/identify` | Read MyKad, QR or typed MRN (REQ-03) | `{mykad{ic, name} \| qr_payload \| mrn}` → `{patient{masked_name, mrn}, appointments_today[], eligible, opens_at?, priority_flags}` | ★ (mrn, qr) |
| API-D02 | `POST /device/kiosk/check-in` | Create the Visit from the kiosk | `{identify_ref, language, print: bool}` → `201 {visit_id, ticket, journey[], tracker_url, print_payload}`; 409 / 425 as API-P02 | ★ |
| API-D03 | `POST /device/kiosk/send-link` | *Send link to phone* | `{visit_id, phone?}` → 202 (SMS via notification-worker) | Pilot |
| API-D04 | `GET /device/displays/{deviceId}/stream` | TV live feed (REQ-25) | SSE: EV-01, EV-02, EV-03, EV-04, EV-07, EV-08, EV-12, EV-13 for the device's stations | ★ |
| API-D05 | `GET /device/displays/{deviceId}/snapshot` | TV polling fallback (5–10 s) | → `{now_calling[], recent[], stations[]}` | ★ |
| API-D06 | `GET /device/doors/{servicePointId}/stream` | Door display (REQ-26) | SSE: EV-03, EV-04, EV-05, EV-06, EV-13 | ★ |
| API-D07 | `GET /device/doors/{servicePointId}/snapshot` | Door polling fallback | → `{current, next[3], service_point}` | ★ |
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
| API-S01 | `GET /staff/stations/{stationId}/queue` | Ordered queue with eligibility, labels, journey (REQ-21) | → `{station, counts{waiting, called, done, no_show, priority}, entries[{entry_id, ticket, patient{masked_name \| name, age, sex, mrn}, category, status, eligible, reason?, appointment_at, waiting_min, journey[], pharmacy_stage?}]}` | ★ |
| API-S02 | `GET /staff/stations/{stationId}/stream` | Live queue (Vaadin @Push or staff-web) | SSE: EV-01..EV-07, EV-12, EV-13, EV-14 | ★ |
| API-S03 | `POST /staff/service-points/{spId}/call-next` | Call the first eligible entry ([02 §6](02-queue-algorithm.md)) | → `200 {entry}`; 204 none eligible; 409 service point busy | ★ |
| API-S04 | `POST /staff/entries/{entryId}/recall` | Recall | → `{entry}`; 409 `MAX_CALLS` reached unless `override: true` (role) | ★ |
| API-S05 | `POST /staff/entries/{entryId}/skip` | Skip | → `{entry}` | ★ |
| API-S06 | `POST /staff/entries/{entryId}/no-show` | Mark no-show | → `{entry}` | ★ |
| API-S07 | `POST /staff/entries/{entryId}/serve-start` | Start serving | → `{entry}` | ★ |
| API-S08 | `POST /staff/entries/{entryId}/serve-complete` | Done; journey advances ([03 §4](03-journey-rules.md)) | → `{entry, next_step?}` | ★ |
| API-S09 | `POST /staff/entries/{entryId}/transfer` | Transfer to another station (EC-08): the entry becomes TRANSFERRED, its step SKIPPED, a STAFF step at the target is ACTIVE at once | `{target_station_id, keep_position: bool}` → `{new_entry}`; 409 `STATION_CLOSED` / `STATE_CONFLICT` | ★ |
| API-S10 | `POST /staff/visits/{visitId}/mark-urgent` | Doctor's order: U ordering (REQ-18, EC-19) | `{reason}` → 200 `{visit_id, urgent}`; role CLINIC (403 otherwise); audited | ★ |
| API-S21 | `POST /staff/visits/{visitId}/category` | Change the visit's priority category, e.g. to STANDARD when no card is shown (EC-23); number and series stay, WAITING entries take the new weight | `{category, reason}` → `{visit_id, ticket, series, category}`; operator of a live entry's station or ADMIN | ★ (built 9 Dec) |
| API-S22 | `POST /staff/stations/{stationId}/arrivals` | Record the arrival from the ticket QR scanned at the counter, or a typed ticket number (REQ-43, [02 §10](02-queue-algorithm.md)); idempotent | `{qr_payload}` → `200 {entry, first_arrival, arrived_at, position{ahead, estimate_min}}`; 404 unknown; 409 `NOT_AT_STATION` / `NOT_CHECKED_IN` / `VISIT_COMPLETED`; 410 expired | ★ |
| API-S17 | `POST /staff/pharmacy/entries/{entryId}/stage` | Screening → Preparation → Ready (REQ-23) | `{stage}` → `{entry}`; READY makes the entry eligible | ★ |

Pharmacy counters call API-S03 on their own service point; only READY entries are eligible.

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
| API-A13 | `GET /admin/reports/{type}?from=&to=&department=&format=pdf \| xlsx` | Seven report types (REQ-32) | Pilot |
| API-A14 | `GET/POST/PUT/DELETE /admin/reports/schedules[/{id}]` | Scheduled email | Pilot |
| API-A15 | `GET /admin/audit?actor=&action=&from=&to=&limit=` | Audit trail (REQ-24), newest first; `action` is a prefix (e.g. `queue.`), default window 7 days, up to 500 rows; ADMIN or MANAGEMENT | ★ |
| API-A16 | `GET /admin/config` (everything below in one read), `GET /admin/issuing-locations`, `PUT /admin/issuing-locations/{code}`, `PUT /admin/facility` (default location, ticket scope) | Issuing locations (REQ-38) | ★ (built 8 Dec) |
| API-A17 | `GET /admin/ticket-series`, `PUT /admin/ticket-series/{code}` | Ticket series: names, counters text, digits, FIFO or weighted (REQ-38) | ★ (built 8 Dec) |
| API-A18 | `GET/POST /admin/ticket-series-rules`, `PUT/DELETE /admin/ticket-series-rules/{id}` | Series rules: CATEGORY, DEPARTMENT, REDIRECT, DEFAULT ([02 §8.2](02-queue-algorithm.md)) | ★ (built 8 Dec) |
| API-A19 | `POST /admin/ticket-series/preview` | Which series a patient (MRN) or a category and department would get | ★ (built 8 Dec) |
| API-A20 | `PUT /admin/stations/{stationId}` | Station switch `arrival_required` (REQ-43); ADMIN, audited | `{arrival_required}` → station | ★ |
| API-A21 | `GET /admin/issuing-locations/{code}/poster` | The poster QR of a location (SCR-10): patient-app URL `/daftar?lokasi=…&kod=…` with a poster code derived from the server secret (no column; rotating the secret voids every poster) | → `{location_code, poster_code, url, qr_payload}` | ★ |

### 5.5 Integration

| Id | Method & path | Purpose | Skeleton |
|---|---|---|---|
| API-I01 | `GET /integration/health` | Liveness for the adapter and gateway | ★ |
| API-I02 | `GET /integration/push-subscriptions?visit_id=` | The notification-worker reads a visit's subscriptions (endpoint, keys, language, tracker URL; no identity); `X-Integration-Key` | ★ |
| API-I03 | `POST /integration/notifications` | The worker reports one delivery outcome `{visit_id, kind, channel, status SENT \| FAILED \| GONE \| SUPPRESSED, subscription_id, detail}`; GONE removes the subscription, five FAILED in a row remove it | ★ |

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
| EV-08 | `display.announce` | TV, edge | `{ticket, service_point_label, station_name{ms,en,zh,ta}, clip_ids[]}` |
| EV-09 | `tracker.position` | patient | `{station, ahead, estimate_min, now_calling, held: bool, journey[]}` |
| EV-10 | `tracker.called` | patient | `{ticket, service_point_label, station_name, directions_url?}` |
| EV-11 | `tracker.done` | patient | `{summary[{station, start, end}], total_min, next_appointment?, feedback_url}` |
| EV-12 | `station.status` | staff, TV | `{station_id, status, occupancy, virtual_hold: bool}` |
| EV-13 | `heartbeat` | all | `{at}` |
| EV-14 | `entry.arrived` | staff | `{entry_id, ticket, station_id, arrived_at, at}` (REQ-43) |

## 7. Error codes

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION` | Body or query invalid; `errors[]` lists fields |
| 401 | `UNAUTHENTICATED` | Missing or invalid token, key or JWT |
| 403 | `FORBIDDEN` | Role or station not permitted |
| 404 | `NOT_FOUND` | Unknown id, or no appointment today (API-P01) |
| 409 | `ALREADY_CHECKED_IN`, `SERVICE_POINT_BUSY`, `MAX_CALLS_REACHED`, `STATE_CONFLICT` | Invariant or state machine refuses the transition |
| 410 | `TOKEN_EXPIRED` | Patient token past `TOKEN_EXPIRY` or Visit terminal |
| 422 | `IDEMPOTENCY_MISMATCH`, `RULE_CYCLE` | Semantic conflicts |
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
data: {"station":{"id":"CLN-ORT","name":"Klinik Ortopedik"},"ahead":0,"estimate_min":5,"now_calling":"P0024","held":false,"journey":[{"station":"LAB-01","status":"DONE"},{"station":"CLN-ORT","status":"ACTIVE"},{"station":"PHM-OP","status":"PLANNED"}]}
```

---
*Requirements covered: REQ-03, REQ-04, REQ-05, REQ-06, REQ-07, REQ-09, REQ-10, REQ-11, REQ-12, REQ-13, REQ-21, REQ-22, REQ-23, REQ-24 (auth), REQ-25, REQ-26, REQ-28–REQ-32 (admin surface), REQ-35, REQ-36 (subscription).*
