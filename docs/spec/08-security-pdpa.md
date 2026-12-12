# 08 · Security and PDPA

**Owns:** identities and credentials, the patient token design, self check-in controls, data classification and minimisation, logging and audit, retention, and the legal baseline. Endpoints are in [04](04-api.md).

## 1. Constants

| Constant | Default | Meaning |
|---|---|---|
| `TOKEN_EXPIRY` | 23:59:59 facility local time on the token's `service_date` | Expiry of every patient token (INV-7) |
| `LOOKUP_ATTEMPTS` | 5 per hour per IP and per facility | Failed attempts allowed on API-P01 and API-P13 before 429 |
| `GEOFENCE_RADIUS_M` | 300 | Default radius around the facility centre for self check-in location checks; per facility 50–2000 m (API-A24) |
| `GEOFENCE_MAX_ACCURACY_M` | 150 | Worst browser-reported accuracy accepted by phone check-in by location (API-P18); a less precise fix is refused with 422 `LOW_ACCURACY` rather than widening the circle (REQ-56) |
| `COMPANION_MAX` | 2 (`hqs.companion-max`) | Unrevoked companion links per visit (REQ-57, API-P19) |
| `STAFF_JWT_TTL` | 8 h | Lifetime of a staff JWT; refreshed through CAS while the HIS session is alive |

## 2. Identities and credentials

| Principal | How identified | Credential | Where it may call | Issued and revoked by |
|---|---|---|---|---|
| Patient | A Visit or Appointment, never a person | Opaque token `pt_` + 128-bit random, stored as SHA-256 hash with scope and expiry | `/public/**` | Issued at check-in, SMS, counter, self check-in or recover; revoked when the Visit is terminal or by staff |
| Companion (REQ-57) | A read-only view of one Visit | Opaque token `pc_` + 192-bit random, stored as SHA-256 hash, scope COMPANION, expiry copied from the visit token | Read paths of `/public/visits/{token}` (§3) | Created and revoked by the patient with the visit token (API-P19); expires with the visit token |
| Device | Device registry entry | Per-device random key in `X-Device-Key`, hashed at rest, plus facility IP allow-list | `/device/**` for its stations only | Admin creates and rotates (API-A06) |
| Staff | CAS 3.6 principal (existing hospital SSO) | QMS JWT (RS256) with `sub`, `roles`, `station_ids`, `facility`, `exp` | `/staff/**`, `/admin/**` by role | API-S19 exchanges a CAS service ticket; revocation by CAS logout and short TTL ([ADR-0009](../adr/0009-cas-to-internal-jwt.md)) |
| HIS server (qms-client) | Service account | Client-credentials token + IP allow-list to the HIS application servers; `X-Acting-User` = CAS username (`request.getRemoteUser()`, equal to `userid.uid_userid`) and `X-Acting-Location` = the HIS session's `sessionLocation` (room or counter resolved from the login machine), both taken by `qms-client` from the HIS session; the HIS uses a CAS 2.0 validator and consumes no CAS attributes, so roles and station come from the HIS session, not from CAS | `/staff/**` | Admin issues; audit records both the service account and the acting user |
| his-adapter, notification-worker | Internal services | mTLS or client credentials on the internal network | `/integration/**`, RabbitMQ | Platform |

Roles: COUNTER, CLINIC, PHARMACY, ADMIN, MANAGEMENT. A command is allowed only if the role matches the endpoint and the entry's station is in the JWT's `station_ids` (or the role is ADMIN).

## 3. Patient token design (REQ-13)

- No patient accounts, passwords or OTPs. The token is the capability: whoever holds the link sees that visit's queue position and journey.
- Scope VISIT: tracker, presence, feedback, push subscription, reminder subscription (API-P17: may create or remove the patient's reminder subscription for this browser, never read it). Scope APPOINTMENT: *My appointments*, confirm, reschedule, check-in. A check-in exchanges an APPOINTMENT token for a VISIT token.
- Expiry `TOKEN_EXPIRY`; a terminal Visit revokes all its tokens (INV-7). After expiry the page shows "This link has expired" with the find-my-ticket entry.
- Scope COMPANION (REQ-57): read-only. Accepted by API-P03 (with `role` = companion, the masked name only, no age, sex or MRN), API-P04 and API-P07 (the companion's own push subscription; it may delete only its own). Refused with 403 `COMPANION_READ_ONLY` on everything that acts for the patient: presence (API-P05), on-my-way (API-P06), rating (API-P11), reminders (API-P17) and further sharing (API-P19); the counter scan (API-S22) refuses a companion link with 403, so only the patient's own QR records arrival. A revoked link answers 404 `LINK_REVOKED` and its push subscriptions are deleted at once; an expired one 410 `TOKEN_EXPIRED`; an unknown one 401. The share URL is returned once at creation and only its hash is kept; the patient lists and revokes links by their public id. At most `COMPANION_MAX` unrevoked links per visit, and companions' phones count towards the visit's 5 push subscriptions. `companion.create` and `companion.revoke` are audited with the visit id and link id only (actor PATIENT_TOKEN).
- Tokens appear in SMS links (`/t/<token>`), kiosk QR codes and printed tickets. Printed QR codes are the main exposure; the ticket says "Keep this slip".
- Rate limits per token: 60 requests per minute; the SSE stream counts as one.

## 4. Self check-in and lookup controls (REQ-05, REQ-11)

| Control | Rule |
|---|---|
| Poster QR | Encodes facility, station and an HMAC signed with `Station.poster_qr_secret`; rotated by reprinting posters; the API rejects unknown or revoked signatures. |
| Scope of match | API-P01 matches only appointments **today** at **that station** for the given IC or MRN; nothing else is searchable. |
| Masking | The response shows the name masked (first letter of each word, e.g. "N*** A*** B*** K****") and the appointment time, so a wrong IC does not reveal a stranger's identity. |
| Attempts | `LOOKUP_ATTEMPTS` failures per IP and per facility per hour, then 429 for the rest of the hour; counters are also kept per IC hash to slow enumeration. |
| Location | Two paths on the poster page. **Check in by location** (REQ-56, API-P18, built 11 Dec 2026, off per facility until the centre is confirmed, OQ-30): accepted only when the phone's fix is inside the facility radius (default `GEOFENCE_RADIUS_M`), allowing for the reported accuracy, and the fix is no worse than `GEOFENCE_MAX_ACCURACY_M`; attempts outside the geofence count against `LOOKUP_ATTEMPTS`. **Check in without location** ("Daftar masuk & bayar", API-P15): accepted on the poster QR alone and treated as `location_unverified`; the counter is meant to see the flag, but the counter screens do not show it yet. The poster QR itself remains the primary proof of presence. |
| Window | Refused before `CHECK_IN_WINDOW_MIN` (EC-14). |
| Find my ticket | API-P12 returns numbers only. API-P13 (recover a tracker link) needs the last 4 digits of the IC or the MRN and is limited as above; it never returns a name. |

## 5. Data classification and minimisation (REQ-37)

| Class | Examples | Where it may appear | Protection |
|---|---|---|---|
| Public | Ticket numbers, station names, room labels, estimates | TV, door, find-my-ticket, SSE to devices | INV-9: nothing identifying alongside |
| Internal | Counts, KPIs, aggregates | Dashboards, reports | Role MANAGEMENT or ADMIN |
| Confidential | Name, MRN, age, sex, phone, appointment times, journey | Staff screens, patient's own tracker (own data only), SMS (never name) | Encrypted at rest (`*_enc`), TLS in transit, role and station scoping |
| Restricted | IC number | Never stored in clear; `ic_hash` only, computed with a per-facility salt | Hash compared, never displayed; last 4 digits checked by hashing the input |
| Not collected | Diagnosis, test results, drug names, charge amounts | Nowhere | The adapter drops these fields before publishing events ([05 §4](05-his-integration.md)) |

Masking rules: self check-in shows a masked name; the tracker shows the patient's own name only if the PWA was opened from a kiosk QR or counter SMS (both already identified) and never on find-my-ticket; door displays may show the doctor's name (staff) but never a patient's.

**Location (REQ-56).** The browser asks for location only when the patient taps "Daftar masuk sekarang — anda di hospital", after the consent line is shown; it takes one high-accuracy fix and no tracking. The latitude and longitude travel to API-P18 once, are used in memory to compute the distance and are then discarded: they are never stored, logged, audited or returned. The LocationCheck row keeps the outcome, a coarse distance band and the accuracy rounded up to 10 m, linked to the visit or appointment; API-P18 GET never returns the facility centre, and a refusal returns only the distance rounded to 10 m.

**Companions (REQ-57).** A companion link reveals what the patient's own tracker does, minus the name (masked) and the age, sex and MRN; it carries no name, MRN, IC or phone of the companion either. Sharing is the patient's choice, revocable at any time, and ends with the visit's own link.

**Appointment reminders (REQ-54, [07 §8](07-notifications.md)).** The reminder subscription (PatientPushSubscription) is the only QMS record kept against a patient rather than a visit, and it outlives the visit token that created it. It holds a browser push endpoint, its keys, the language and the user agent, linked to the patient id; no name, MRN, IC or phone. The VISIT token can add or remove it (API-P17) but no response returns the patient id, visit id or MRN. ReminderSent rows, the outbox message `qms.notify.appointment_reminder`, the push text and the admin list (API-A23) carry the clinic, date, time, count and link only. The self-check-in link carries the location's poster code, not a patient token, so a reminder seen by someone else reveals no more than the poster on the clinic wall plus the clinic and time. Opting in on the tracker is the patient's choice for that device; "Matikan peringatan" withdraws it, and an unreachable device is removed automatically (GONE, or five failures in a row).

## 6. Logging, audit and monitoring

- Application logs carry request ids, token ids (hash prefix), MRN only at DEBUG in non-production, and **never** IC numbers, names or phone numbers. Log scrubbing is enforced by a logging filter with tests.
- AuditLog (INV-10) records every staff and admin command with actor, acting user, action, target, before/after and request id; viewable in API-A15; retained per §7.
- Security events raised as alerts: repeated 401/403 from one IP, lookup limit hits, device key used from an unexpected IP, JWT signature failures, outbox or DLQ growth.
- Secrets (JWT keys, VAPID keys, SMS gateway credentials, DB passwords) live in the platform secret store, never in the repository or images; rotation procedure in [plan/04](../plan/04-environments-cicd.md).

## 7. Retention (Default; confirm with the hospital records policy)

| Data | Retention | Then |
|---|---|---|
| Visit, journey, entries, call events with identifiers | 90 days after the service date | Pseudonymised: name, phone, MRN replaced by a stable per-patient pseudonym; kept for KPIs |
| Pseudonymised operational data and KpiSnapshot | 5 years | Deleted |
| Appointments and patient cache from HIS | While the appointment is in the future, then as Visit data | Pseudonymised with the visit |
| Push subscriptions of a visit | Until the Visit is terminal + 7 days; a companion's at once when its link is revoked | Deleted |
| Location checks (LocationCheck, REQ-56) | Proposed 90 days (to be confirmed, OQ-30); no purge job yet | Deleted |
| Patient-level reminder subscriptions (REQ-54) | 180 days after last use (built default; to be confirmed, OQ-28) | Deleted by the reminder job |
| Reminder records (ReminderSent) and their notification log rows | Not set yet (OQ-28); proposed: as Visit data | — |
| Integration messages (payload) | 30 days | Payload deleted; metadata kept 1 year |
| Audit log | 7 years | Archived per government record rules |
| Feedback | Indefinitely, without identifiers | — |

## 8. Legal baseline

The Personal Data Protection Act 2010 does not bind the Federal Government (s.3(1)), but the project applies it as a **contract baseline**, together with the public-sector data handling circular SPA 2/2021 and KKM's ICT security policy (confirm the exact instruments during discovery, OQ-10). Practical consequences are already in this file: minimisation, purpose limitation (queue management only), no secondary use of HIS data, masking on anything a patient can see, retention limits, and audit.

## 9. Application security

- TLS 1.2+ everywhere; HSTS on the PWA host; the PWA and kiosk set a strict Content Security Policy and never load third-party scripts.
- Input validation at the API edge; HL7 and event payloads validated against the schema before use.
- Dependencies scanned in CI (Trivy, SonarQube); images rebuilt monthly for base-image patches ([plan/04](../plan/04-environments-cicd.md)).
- Kiosk runs in a locked browser kiosk mode; MyKad reader agent exposes only a local loopback API to the kiosk app.
- Vaadin screens inherit the HIS session security; `qms-client` holds the service credential in the HIS server configuration, never in the browser.

---
*Requirements covered: REQ-05 (controls), REQ-11, REQ-13, REQ-24, REQ-35, REQ-37, REQ-54 (reminder subscription and retention), REQ-56 (location minimisation), REQ-57 (companion scope and token).*
