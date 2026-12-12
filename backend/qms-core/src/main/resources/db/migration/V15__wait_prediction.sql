-- Wait-time prediction from history (docs/spec/02 §7.1; API-A25, API-A26).
-- station_wait_profile holds aggregates only: per station, ISO day of week (1 = Monday .. 7 = Sunday) and local hour
-- (facility time zone) over the last PREDICTION_HISTORY_WEEKS weeks before the build day. No visit, entry or patient
-- reference is kept. Rebuilt nightly and on demand (API-A26); a rebuild replaces every row.
create table if not exists station_wait_profile (
    station_id          varchar(32)  not null references station(id),
    dow                 smallint     not null check (dow between 1 and 7),
    hour                smallint     not null check (hour between 0 and 23),
    samples             integer      not null default 0,   -- served entries whose service started in this hour
    days                integer      not null default 0,   -- distinct days that had service in this hour
    service_median_min  numeric(7,2),                      -- SERVE_START -> SERVE_END per patient
    service_p80_min     numeric(7,2),
    wait_samples        integer      not null default 0,   -- entries that joined in this hour and were called
    wait_median_min     numeric(7,2),                      -- joined -> first CALL
    wait_p80_min        numeric(7,2),
    throughput_per_hour numeric(7,2),                      -- served per hour (samples / days)
    open_points         numeric(5,2),                      -- mean distinct service points serving in the hour
    window_from         date         not null,
    window_to           date         not null,
    built_at            timestamptz  not null,
    primary key (station_id, dow, hour)
);

-- The estimate the patient saw when the entry joined, so qms_prediction_abs_error_minutes can be recorded at the first call.
alter table queue_entry add column if not exists predicted_wait_min integer;
