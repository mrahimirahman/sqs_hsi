# 07 · Notifications

**Owns:** channels, notification kinds and schedule, the push-to-SMS fallback, message templates, languages, the notification constants, and the TV voice announcements (§9). Notification states are in [01 §3.4](01-domain-model.md); the *5 left* trigger is in [02 §5](02-queue-algorithm.md). Implemented by `notification-worker` ([ADR-0001](../adr/0001-modular-monolith-two-deployables.md)).

## 1. Constants

| Constant | Default | Meaning |
|---|---|---|
| `SMS_FALLBACK_SEC` | 60 | Seconds after a push is sent without a delivery receipt before an SMS is sent instead |
| `SMS_MAX_CHARS` | 160 | Maximum length of one SMS template after placeholder substitution (one GSM-7 segment) |
| `REMINDER_HOUR` | 09:00 | Local time at which reminder notifications are sent |
| `QUIET_HOURS` | 22:00–07:00 | No SMS is sent in this window except CALLED (never happens outside opening hours anyway); reminders due in quiet hours wait until `REMINDER_HOUR` |
| `REMINDER_TICK_SEC` | 600 | How often `qms-core` checks whether the day-before reminder job is due (§8); environment `QMS_REMINDER_TICK_SEC` |
| `ANNOUNCE_GAP_MS` | 800 | Silence between two TV announcements, and between a recall and its repeat (§9) |
| `ANNOUNCE_MAX_AGE_SEC` | 60 | A call older than this when its turn comes in the TV announcement queue is skipped, not spoken (§9) |

## 2. Channels

| Channel | Role | Cost | Conditions |
|---|---|---|---|
| Web Push (VAPID) | Primary (REQ-36) | None | Needs a PushSubscription for the visit or appointment. iOS and iPadOS 16.4+ deliver push only to a PWA added to the Home Screen, so many iPhone users will have no subscription. |
| SMS | Fallback and first contact | Per message (budget: about half of visits early in the pilot) | Needs `Patient.phone_enc` from the HIS or a number typed at kiosk or counter. Sent through a MyGovCloud-approved gateway (OQ-04). |
| WhatsApp | Planned for a later phase | Per conversation | Off by default; the schema allows a third channel. |

Channel selection per notification: push if a subscription exists, else SMS if a phone exists, else SUPPRESSED (the patient relies on TV and door displays, EC-13).

## 3. Kinds and schedule

| Kind | Trigger | Default timing | Channel rule | Content |
|---|---|---|---|---|
| REMINDER_3D | Appointment SCHEDULED or CONFIRMED | 3 days before at `REMINDER_HOUR` | SMS for a first contact (there is no subscription yet); push if a subscription exists from an earlier visit | Date, number of appointments, arrival slot, confirm link (SCR-03) |
| REMINDER_1D | Same | 1 day before at `REMINDER_HOUR` | As above | Same, shorter. **Built 11 Dec 2026** as kind APPOINTMENT_REMINDER, Web Push only (REQ-54, §8) |
| FIVE_LEFT | Eligible entries ahead ≤ `FIVE_LEFT_THRESHOLD` ([02 §5](02-queue-algorithm.md)) | Immediately, once per entry | Push, else SMS | Station, "about N minutes", tracker link |
| CALLED | Entry → CALLED | Immediately | Push; SMS only if no subscription **and** presence = VIRTUAL | Ticket, room or counter |
| RECALLED | Entry → CALLED again | Immediately | As CALLED | Same, "second call" |
| RESCHEDULE_ACK | API-P10 | Immediately | Same channel the request came from | "Request received; the clinic will contact you" |
| VISIT_DONE | Visit → COMPLETED | Immediately | Push only | Summary link (SCR-06) |

A CALLED or RECALLED notification is CANCELLED if the entry reaches SERVING before it is sent. All kinds are CANCELLED when the Visit becomes terminal.

## 4. Fallback logic

```
send(n):
  if n.channel == PUSH:
      deliver via Web Push; mark SENT
      if no delivery receipt within SMS_FALLBACK_SEC and phone exists:
          create n' = copy(n, channel=SMS, fallback_of=n); mark n FAILED; send(n')
  elif n.channel == SMS:
      deliver via gateway; mark SENT; DELIVERED on gateway receipt; FAILED on gateway error (no further fallback)
```

A push subscription that returns 404 or 410 from the push service is deleted and the patient is treated as unsubscribed for the rest of the visit. The tracker shows "No notifications? We will send an SMS as backup" (SCR-04).

## 5. Templates

Templates are configured per kind and language in SCR-20 (API-A05) and rendered by the worker.

| Rule | Detail |
|---|---|
| Placeholders | `{count}`, `{date}`, `{time}`, `{slot}`, `{station}`, `{room}`, `{ticket}`, `{ahead}`, `{eta}`, `{link}`, `{facility}`. No placeholder for name, MRN, IC, diagnosis or drug. |
| Length | After substitution an SMS must fit `SMS_MAX_CHARS`; the editor shows the count with the longest realistic values and refuses to save a longer template. Links use the short tracker form (`/t/<token>`). |
| Privacy | Templates never mention the patient's name, diagnosis or medication (REQ-37). Station names are allowed (they are on the appointment slip). |
| Languages | BM and EN templates are mandatory for every kind and are the only languages (REQ-14; Mandarin and Tamil removed from scope on 11 Dec 2026, user decision). Language comes from the kiosk choice, the PWA setting, or defaults to BM. |
| Sender | SMS sender id is the facility's registered id; push shows the facility name and icon. |

Default BM 3-day reminder (from the prototype):

> Hospital Sultan Ismail: Anda ada {count} temujanji pada {date}. Sila tiba {slot}. Sahkan: {link}

Built day-before reminder texts (REQ-54; fixed in the worker's `PushMessages` until the API-A05 template editor exists):

| Case | BM | EN |
|---|---|---|
| One appointment tomorrow, self-check-in link | Peringatan: temujanji anda di Klinik Ortopedik esok jam 09:30. Daftar masuk dari telefon: {link} | Reminder: your appointment at Klinik Ortopedik is tomorrow at 09:30. Check in from your phone: {link} |
| Several appointments | Peringatan: 3 temujanji anda esok, yang pertama di Klinik Ortopedik jam 09:30. … | Reminder: you have 3 appointments tomorrow, the first at Klinik Ortopedik at 09:30. … |
| Date other than tomorrow (run by API-A23 for a later date) | "esok" / "tomorrow" is replaced by the date | |
| No active self-check-in location (LANDING link) | … Buka aplikasi giliran: {link} | … Open the queue app: {link} |

Push title: "Peringatan temujanji" / "Appointment reminder". **Known issue:** the BM text with the full `/daftar?lokasi=…&kod=…` link is 162 characters, above `SMS_MAX_CHARS`; it is fine for push, but an SMS reminder needs a short link (as `/t/<token>` for the tracker) before the SMS channel carries reminders.

## 6. Delivery and operations

- The worker consumes outbox events (`entry.called`, `five_left`, `visit.completed`, appointment upserts) from RabbitMQ and schedules Notification rows; a scheduler sends due rows every 10 s.
- Retries: push 2 attempts; SMS 3 attempts with backoff; then FAILED with the provider error stored.
- Receipts: Web Push has no delivery receipt from the browser; the PWA acknowledges receipt by calling API-P04's stream or a lightweight `POST /public/visits/{token}/ack` when it displays the notification. SMS receipts come from the gateway callback.
- Metrics: `notifications_total{kind,channel,status}`, `notification_fallback_total`, `sms_cost_estimate` (count × unit price configured in SCR-20).
- Cost report: SCR-17 *Notifications and SMS cost* uses these metrics.

**Built 11 Dec 2026 (Web Push only; SMS and CAS deferred):** qms-core owns `push_subscription` and the `notification` log (module `notification`, API-P07, API-I02/I03, the log at `GET /admin/notifications`); the notification-worker's `PushProvider` consumes `tracker.called`, `entry.recalled`, `qms.notify.five_left` and `qms.visit.completed`, reads the visit's subscriptions through the integration key, sends a VAPID-signed, encrypted push (library `nl.martijndwars:web-push`) with the Angular service-worker payload shape (`notification.data.onActionClick` opens the tracker) and reports SENT / FAILED / GONE back; the VAPID private key lives in the worker only (`QMS_VAPID_*`); the tracker button "Hidupkan notifikasi" subscribes with `SwPush`. Texts: `PushMessages` (BM/EN, ticket and station only). Retries and SMS fallback: not yet.

## 7. Patient controls

- Turning notifications on is a button on SCR-03 and SCR-04 (REQ-36); there is no account, so turning them off is closing the PWA or replying STOP to the SMS sender (gateway opt-out list honoured for reminders, not for CALLED during a visit).
- Appointment reminders (REQ-54) are a separate choice on the tracker's waiting and done screens: "Ingatkan saya untuk temujanji akan datang" registers a patient-level subscription (API-P17) and "Matikan peringatan" removes it for this browser. Visit notifications and reminders can be on or off independently.
- Companion phone: counter staff may record a companion's number for the visit (API-S11); it receives the same notifications as the patient would.
- Companion link (REQ-57, built 11 Dec 2026): a companion following the ticket through a companion link may press "Hidupkan notifikasi" on their own phone (API-P07 with the companion token); that subscription receives the visit's push notifications (FIVE_LEFT, CALLED, RECALLED, VISIT_DONE) and opens the companion's link, counts towards the visit's 5 subscriptions, and is deleted when the patient revokes the link. API-I02 marks such a subscription `companion: true`, and the worker then sends VISIT_DONE as "Lawatan pesakit telah selesai. Terima kasih." / "The patient's visit is complete. Thank you." without the rating invitation, which a companion cannot act on (API-P11 refuses companion tokens); the other kinds use the patient's texts (closed 11 Dec 2026).

## 8. Day-before appointment reminder (built 11 Dec 2026)

REQ-54; the one-day part of REQ-02 by Web Push only. Owned by `qms-core` module `notification` (`ReminderService`, migration V12) and delivered by the `notification-worker`.

**Subscription.** A reminder must reach the phone before tomorrow's visit is checked in, so it cannot use the visit's PushSubscription. On the tracker the patient opts in; the PWA sends the browser's subscription with the visit token to API-P17, and `qms-core` stores a PatientPushSubscription against the visit's patient ([01 §2.3](01-domain-model.md)): at most 5 per patient, one row per patient and endpoint (one phone may hold reminders for several patients, e.g. a parent and a child). The browser never sees the patient id.

**Job.**

1. Every `REMINDER_TICK_SEC` the job checks the facility clock. It runs when `Facility.reminders_enabled` is true, the time is at or after `REMINDER_HOUR` and outside `QUIET_HOURS`; the target date is tomorrow.
2. It selects tomorrow's appointments in status SCHEDULED or CONFIRMED whose patient has a PLANNED visit for that date, and groups them by patient: one reminder per patient naming the **earliest** appointment (clinic and time) and the number of appointments.
3. ReminderSent is unique per patient, date and kind, so later ticks and a manual run never send twice (`already_sent` in the API-A23 result).
4. The link is the self-check-in page `/daftar?lokasi=…&kod=…` ([13](13-self-payment.md), API-A21) of the clinic's issuing location (the facility default, REG-MAIN at HSI) when that location is active (`link_kind` DAFTAR); otherwise the patient app's landing page (LANDING).
5. It writes the ReminderSent row (no name, MRN or phone) and an outbox message `qms.notify.appointment_reminder` with no station and no visit, so it reaches no SSE stream. Payload: reminder id, service date, appointment time, appointment count, clinic name (ms, en), facility name, link, link kind and the number of patient subscriptions; no personal data.
6. On the same tick, patient subscriptions unused for the retention period in [08 §7](08-security-pdpa.md) are purged.

Administrators can run the job for a date at once and list what was sent with the delivery outcomes (API-A23); a run inside `QUIET_HOURS` is refused unless explicitly overridden.

**Delivery.** The worker reads the subscriptions with API-I04, renders the text in each subscription's language (§5), and sends a Web Push with tag `reminder-<id>` (a repeat replaces, not stacks) and a time-to-live of 1 day. It reports each outcome with API-I03 using `reminder_id`: SENT sets the subscription's `last_used_at`; GONE, or five FAILED in a row, delete the patient-level subscription. A reminder for a patient with no subscription is reported SUPPRESSED and written as one LOG line (`LogProvider`), with no identity.

**Deferred:** SMS reminders (needs the gateway, OQ-04, and a short link, §5), the 3-day reminder REMINDER_3D with confirm and reschedule (SCR-03), the schedule and template settings in SCR-20 (API-A05; the only switch today is `reminders_enabled`), and push retries.

## 9. Voice announcements on the TV (built 11 Dec 2026)

REQ-55; the audio part of REQ-14 and REQ-25. Built in `frontend/apps/tv-display` (`src/app/audio`); no server change.

| Topic | Behaviour |
|---|---|
| Trigger | Every `display.announce` (EV-08) that follows `entry.called` (EV-03) or `entry.recalled` (EV-04) on the TV stream (API-D04) |
| Sentence | A chime, then BM, then EN: "Nombor C, 0, 0, 0, 2. Sila ke Kaunter 8." / "Number C, 0, 0, 0, 2. Please go to Counter 8." Ticket characters are read one by one; room and counter numbers 0–20 are whole words, 21–99 tens plus ones, larger numbers digit by digit; labels other than "Bilik/Room n" or "Kaunter/Counter n" need a `place:<label>` clip |
| Clips | Concatenated with Web Audio from `apps/tv-display/public/audio` (`manifest.json`): per language 58 clips (`number`, `go-to`, `room`, `counter`, `letter-a`..`letter-z`, `num-0`..`num-20`, `num-30`..`num-90`) and one shared `chime` |
| Fallback | If a clip a sentence needs is missing, that sentence is spoken with the browser's SpeechSynthesis; BM needs an `ms-*` voice and is skipped if the device has none |
| Queue | Announcements never overlap; `ANNOUNCE_GAP_MS` between them; a call older than `ANNOUNCE_MAX_AGE_SEC` when its turn comes is skipped (e.g. after a reconnect replay); a recall is played twice; the same call queued twice is played once |
| Settings per TV | URL parameters `?audio=on\|off` and `?voice=both\|ms\|en\|en,ms` (order of languages) |
| Autoplay | When the browser blocks sound, an overlay "Hidupkan bunyi" asks for one tap; the choice is kept in the browser (`localStorage` key `hqs.tv.sound`). Kiosk-mode TVs start Chrome with `--autoplay-policy=no-user-gesture-required` so no tap is needed ([09 §7](09-nfr-operations.md)) |
| Screen | The footer shows the sentence being spoken |
| Offline | The service worker caches `/audio/**`, so clips play while the network is down (NFR-09) |

**Placeholder clips.** The clips in the repository are synthetic (Windows SAPI; BM spoken by an English voice from phonetic spellings) and `manifest.json` marks them `placeholder`; they must not go live. HSI must record the real clips; the list and the recording rules are in `apps/tv-display/public/audio/README.md` (owner: OQ-29).

**Limits:** the clip endpoint API-D08 and the `clip_ids` of EV-08 are unused; no audio cache on the edge node; clinic names are not spoken unless a `place:<label>` clip is added; skipping stale calls relies on NTP-synchronised clocks (NFR-18); sound comes from each TV device, so each of the four audio zones should have one TV with audio on and the others set to `?audio=off`.

---
*Requirements covered: REQ-02, REQ-08 (notification part), REQ-09 (push), REQ-14 (languages), REQ-29, REQ-36, REQ-37 (template privacy), REQ-54 (day-before reminder), REQ-55 (voice announcements), REQ-57 (companion push).*
