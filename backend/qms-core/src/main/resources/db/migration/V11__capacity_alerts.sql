-- Clinic capacity alerts (API-A22, API-S26, EV-17, EV-18) and the satisfaction report (API-A13 type "satisfaction").
-- Thresholds are per station and off by default (null). The evaluator runs every 60 s: it raises an alert when the
-- longest current wait among WAITING entries reaches wait_alert_minutes (or the WAITING count reaches
-- queue_length_alert) and clears it once the value falls below 80 % of the threshold (hysteresis).
alter table station add column if not exists wait_alert_minutes integer check (wait_alert_minutes is null or wait_alert_minutes > 0);
alter table station add column if not exists queue_length_alert integer check (queue_length_alert is null or queue_length_alert > 0);

create table if not exists station_alert (
    id            bigserial    primary key,
    facility_code varchar(16)  not null references facility (code),
    station_id    varchar(32)  not null references station (id),
    kind          varchar(16)  not null check (kind in ('WAIT', 'QUEUE_LENGTH')),
    value         integer      not null,   -- value when raised (minutes for WAIT, entries for QUEUE_LENGTH)
    peak_value    integer      not null,   -- highest value seen while active
    threshold     integer      not null,   -- threshold in force when raised
    raised_at     timestamptz  not null,
    cleared_at    timestamptz,
    cleared_value integer
);
-- at most one active alert per station and kind
create unique index if not exists ux_station_alert_active on station_alert (station_id, kind) where cleared_at is null;
create index if not exists ix_station_alert_raised on station_alert (raised_at desc);

-- The satisfaction report reads feedback by visit day; visits are already indexed by facility and date.
create index if not exists ix_queue_entry_visit_status on queue_entry (visit_id, status);
