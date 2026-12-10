# 08 · Security and PDPA

**Owns:** identities and credentials, the patient token design, self check-in controls, data classification and minimisation, logging and audit, retention, and the legal baseline. Endpoints are in [04](04-api.md).

## 1. Constants

| Constant | Default | Meaning |
|---|---|---|
| `TOKEN_EXPIRY` | 23:59:59 facility local time on the token's `service_date` | Expiry of every patient token (INV-7) |
| `LOOKUP_ATTEMPTS` | 5 per hour per IP and per facility | Failed attempts allowed on API-P01 and API-P13 before 429 |
| `GEOFENCE_RADIUS_M` | 300 | Default radius around the facility centre for self check-in location checks |
| `STAFF_JWT_TTL` | 8 h | Lifetime of a staff JWT; refreshed through CAS while the HIS session is alive |

## 2. Identities and credentials

| Principal | How identified | Credential | Where it may call | Issued and revoked by |
|---|---|---|---|---|
| Patient | A Visit or Appointment, never a person | Opaque token `pt_` + 128-bit random, stored as SHA-256 hash with scope and expiry | `/public/**` | Issued at check-in, SMS, counter, self check-in or recover; revoked when the Visit is terminal or by staff |
| Device | Device registry entry | Per-device random key in `X-Device-Key`, hashed at rest, plus facility IP allow-list | `/device/**` for its stations only | Admin creates and rotates (API-A06) |
| Staff | CAS 3.6 principal (existing hospital SSO) | QMS JWT (RS256) with `sub`, `roles`, `station_ids`, `facility`, `exp` | `/staff/**`, `/admin/**` by role | API-S19 exchanges a CAS service ticket; revocation by CAS logout and short TTL ([ADR-0009](../adr/0009-cas-to-internal-jwt.md)) |
| HIS server (qms-client) | Service account | Client-credentials token + IP allow-list to the HIS application servers; `X-Acting-User` = CAS username (`request.getRemoteUser()`, equal to `userid.uid_userid`) and `X-Acting-Location` = the HIS session's `sessionLocation` (room or counter resolved from the login machine), both taken by `qms-client` from the HIS session; the HIS uses a CAS 2.0 validator and consumes no CAS attributes, so roles and station come from the HIS session, not from CAS | `/staff/**` | Admin issues; audit records both the service account and the acting user |
| his-adapter, notification-worker | Internal services | mTLS or client credentials on the internal network | `/integration/**`, RabbitMQ | Platform |

Roles: COUNTER, CLINIC, PHARMACY, ADMIN, MANAGEMENT. A command is allowed only if the role matches the endpoint and the entry's station is in the JWT's `station_ids` (or the role is ADMIN).

## 3. Patient token design (REQ-13)

- No patient accounts, passwords or OTPs. The token is the capability: whoever holds the link sees that visit's queue position and journey.
- Scope VISIT: tracker, presence, feedback, push subscription. Scope APPOINTMENT: *My appointments*, confirm, reschedule, check-in. A check-in exchanges an APPOINTMENT token for a VISIT token.
- Expiry `TOKEN_EXPIRY`; a terminal Visit revokes all its tokens (INV-7). After expiry the page shows "This link has expired" with the find-my-ticket entry.
- Tokens appear in SMS links (`/t/<token>`), kiosk QR codes and printed tickets. Printed QR codes are the main exposure; the ticket says "Keep this slip".
- Rate limits per token: 60 requests per minute; the SSE stream counts as one.

## 4. Self check-in and lookup controls (REQ-05, REQ-11)

| Control | Rule |
|---|---|
| Poster QR | Encodes facility, station and an HMAC signed with `Station.poster_qr_secret`; rotated by reprinting posters; the API rejects unknown or revoked signatures. |
| Scope of match | API-P01 matches only appointments **today** at **that station** for the given IC or MRN; nothing else is searchable. |
| Masking | The response shows the name masked (first letter of each word, e.g. "N*** A*** B*** K****") and the appointment time, so a wrong IC does not reveal a stranger's identity. |
| Attempts | `LOOKUP_ATTEMPTS` failures per IP and per facility per hour, then 429 for the rest of the hour; counters are also kept per IC hash to slow enumeration. |
| Location | If the browser grants location, the check-in is accepted only within `GEOFENCE_RADIUS_M` of the facility centre; if denied or unavailable, the check-in is accepted but flagged `location_unverified` and the counter can see it. The poster QR itself is the primary proof of presence. |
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
| Push subscriptions | Until the Visit is terminal + 7 days | Deleted |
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
*Requirements covered: REQ-05 (controls), REQ-11, REQ-13, REQ-24, REQ-35, REQ-37.*
