-- Queue rules per station ("Peraturan giliran", API-A20), both off by default so existing behaviour is unchanged.
--
-- 1. Automatic no-show: a CALLED entry not served CALL_TIMEOUT_MIN after its last call, once it has been called
--    auto_no_show_after_calls times (NULL = MAX_CALLS), is re-queued at the end of the waiting list with its number the
--    first time (auto_requeue_once) and released as NO_SHOW the next time. Done by a system sweep, audited as SYSTEM.
-- 2. Late arrival: a patient who checks in (or, where arrival is required, scans in at the counter) more than
--    late_arrival_min minutes after the appointment time loses the priority weight (standard weight) and keeps the
--    check-in / arrival time as joining time. NULL = rule off.
alter table station add column if not exists auto_no_show_enabled boolean not null default false;
alter table station add column if not exists auto_no_show_after_calls integer;
alter table station add column if not exists auto_requeue_once boolean not null default true;
alter table station add column if not exists late_arrival_min integer;
alter table station drop constraint if exists ck_station_auto_no_show_after_calls;
alter table station add constraint ck_station_auto_no_show_after_calls check (auto_no_show_after_calls is null or auto_no_show_after_calls between 1 and 10);
alter table station drop constraint if exists ck_station_late_arrival_min;
alter table station add constraint ck_station_late_arrival_min check (late_arrival_min is null or late_arrival_min between 1 and 480);

-- How often the entry was put back by the automatic rule, and by how many minutes the patient was late (NULL = on time).
alter table queue_entry add column if not exists requeue_count integer not null default 0;
alter table queue_entry add column if not exists late_min integer;
