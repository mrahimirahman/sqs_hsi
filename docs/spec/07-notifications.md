# 07 · Notifications

**Owns:** channels, notification kinds and schedule, the push-to-SMS fallback, message templates, languages, and the notification constants. Notification states are in [01 §3.4](01-domain-model.md); the *5 left* trigger is in [02 §5](02-queue-algorithm.md). Implemented by `notification-worker` ([ADR-0001](../adr/0001-modular-monolith-two-deployables.md)).

## 1. Constants

| Constant | Default | Meaning |
|---|---|---|
| `SMS_FALLBACK_SEC` | 60 | Seconds after a push is sent without a delivery receipt before an SMS is sent instead |
| `SMS_MAX_CHARS` | 160 | Maximum length of one SMS template after placeholder substitution (one GSM-7 segment) |
| `REMINDER_HOUR` | 09:00 | Local time at which reminder notifications are sent |
| `QUIET_HOURS` | 22:00–07:00 | No SMS is sent in this window except CALLED (never happens outside opening hours anyway); reminders due in quiet hours wait until `REMINDER_HOUR` |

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
| REMINDER_1D | Same | 1 day before at `REMINDER_HOUR` | As above | Same, shorter |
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
| Languages | BM and EN templates are mandatory; Mandarin and Tamil optional per kind. Language comes from the kiosk choice, the PWA setting, or defaults to BM. |
| Sender | SMS sender id is the facility's registered id; push shows the facility name and icon. |

Default BM 3-day reminder (from the prototype):

> Hospital Sultan Ismail: Anda ada {count} temujanji pada {date}. Sila tiba {slot}. Sahkan: {link}

## 6. Delivery and operations

- The worker consumes outbox events (`entry.called`, `five_left`, `visit.completed`, appointment upserts) from RabbitMQ and schedules Notification rows; a scheduler sends due rows every 10 s.
- Retries: push 2 attempts; SMS 3 attempts with backoff; then FAILED with the provider error stored.
- Receipts: Web Push has no delivery receipt from the browser; the PWA acknowledges receipt by calling API-P04's stream or a lightweight `POST /public/visits/{token}/ack` when it displays the notification. SMS receipts come from the gateway callback.
- Metrics: `notifications_total{kind,channel,status}`, `notification_fallback_total`, `sms_cost_estimate` (count × unit price configured in SCR-20).
- Cost report: SCR-17 *Notifications and SMS cost* uses these metrics.

**Built 11 Dec 2026 (Web Push only; SMS and CAS deferred):** qms-core owns `push_subscription` and the `notification` log (module `notification`, API-P07, API-I02/I03, the log at `GET /admin/notifications`); the notification-worker's `PushProvider` consumes `tracker.called`, `entry.recalled`, `qms.notify.five_left` and `qms.visit.completed`, reads the visit's subscriptions through the integration key, sends a VAPID-signed, encrypted push (library `nl.martijndwars:web-push`) with the Angular service-worker payload shape (`notification.data.onActionClick` opens the tracker) and reports SENT / FAILED / GONE back; the VAPID private key lives in the worker only (`QMS_VAPID_*`); the tracker button "Hidupkan notifikasi" subscribes with `SwPush`. Texts: `PushMessages` (BM/EN, ticket and station only). Retries and SMS fallback: not yet.

## 7. Patient controls

- Turning notifications on is a button on SCR-03 and SCR-04 (REQ-36); there is no account, so turning them off is closing the PWA or replying STOP to the SMS sender (gateway opt-out list honoured for reminders, not for CALLED during a visit).
- Companion phone: counter staff may record a companion's number for the visit (API-S11); it receives the same notifications as the patient would.

---
*Requirements covered: REQ-02, REQ-08 (notification part), REQ-09 (push), REQ-14 (languages), REQ-29, REQ-36, REQ-37 (template privacy).*
