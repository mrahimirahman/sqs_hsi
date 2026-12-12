-- Appointment reminder the day before (docs/spec/07 §3 REMINDER_1D; API-P17, API-A23, API-I04).
--
-- 1. patient_push_subscription: the browser's Web Push subscription kept against the patient (not the visit), so a
--    reminder can reach the phone before tomorrow's visit exists. Registered from the tracker with the visit token
--    (API-P17); the browser never sees the patient id. The same endpoint may serve several patients (a parent's phone),
--    so the key is (patient_id, endpoint); at most 5 per patient (enforced in NotificationService). Rows the push
--    service answers 404/410 for, or five failures in a row, are deleted; rows unused for 180 days are purged by the
--    reminder job (retention default; confirm with docs/spec/08 §7).
-- 2. reminder_sent: one row per patient and service date, the idempotency key of the daily job. Carries the
--    appointment time, clinic and check-in link kind; no name, MRN or phone (docs/spec/08 §6).
-- 3. notification log rows may now belong to a reminder instead of a visit.
-- 4. facility.reminders_enabled: the minimal on/off switch for the job (API-A05 settings are not built yet; default on).

create table if not exists patient_push_subscription (
    id           uuid primary key,
    patient_id   uuid not null references patient (id),
    endpoint     text not null,
    p256dh       text not null,
    auth         text not null,
    language     varchar(5) not null default 'ms',
    user_agent   varchar(200),
    failures     int not null default 0,
    created_at   timestamptz not null,
    last_used_at timestamptz,
    unique (patient_id, endpoint)
);
create index if not exists ix_patient_push_subscription_patient on patient_push_subscription (patient_id);

create table if not exists reminder_sent (
    id                uuid primary key,
    facility_code     varchar(16) not null references facility (code),
    patient_id        uuid not null references patient (id),
    service_date      date not null,
    kind              varchar(30) not null default 'APPOINTMENT_REMINDER',
    appointment_id    uuid not null references appointment (id),
    visit_id          uuid,
    station_id        varchar(32) not null,
    scheduled_at      timestamptz not null,
    appointment_count int not null default 1,
    location_code     varchar(32),
    link_kind         varchar(10) not null check (link_kind in ('DAFTAR', 'LANDING')),
    subscriptions     int not null default 0,
    triggered_by      varchar(10) not null check (triggered_by in ('SCHEDULE', 'ADMIN')),
    created_at        timestamptz not null,
    unique (patient_id, service_date, kind)
);
create index if not exists ix_reminder_sent_date on reminder_sent (facility_code, service_date);

alter table notification alter column visit_id drop not null;
alter table notification add column if not exists reminder_id uuid;
create index if not exists ix_notification_reminder on notification (reminder_id) where reminder_id is not null;

alter table facility add column if not exists reminders_enabled boolean not null default true;
