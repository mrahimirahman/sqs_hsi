-- Phone check-in by location (docs/spec/08 §1 GEOFENCE_RADIUS_M, §4 "Location"; API-P18, API-A24).
--
-- 1. facility.geofence_enabled: the switch for "Daftar masuk sekarang — anda di hospital" (off by default; an admin
--    turns it on in Tetapan > Lokasi & aliran once HSI has confirmed the centre). geofence_lat / geofence_lng /
--    geofence_radius_m already exist since V1.
-- 2. HSI's centre is re-seeded to 1.5338, 103.7928. THIS IS APPROXIMATE (taken from a map, not surveyed): HSI must
--    confirm the coordinates of the main entrance / registration hall before the switch is turned on. V2 had seeded
--    1.5083, 103.7986, which does not match the hospital site. The radius stays at GEOFENCE_RADIUS_M (300 m).
-- 3. location_check: one row per phone check-in attempt by location. Data minimisation (docs/spec/08 §5): the raw
--    latitude and longitude are NEVER stored, here or anywhere else; only the outcome, a coarse distance bucket and the
--    accuracy the browser reported (rounded up to 10 m). Kept as Visit data (90 days, docs/spec/08 §7).

alter table facility add column if not exists geofence_enabled boolean not null default false;

update facility set geofence_lat = 1.5338, geofence_lng = 103.7928 where code = 'HSI';

create table if not exists location_check (
    id              uuid primary key,
    facility_code   varchar(16) not null references facility (code),
    visit_id        uuid,
    appointment_id  uuid,
    outcome         varchar(20) not null check (outcome in ('VERIFIED', 'OUTSIDE_GEOFENCE', 'LOW_ACCURACY')),
    distance_bucket varchar(16),
    accuracy_m      int,
    created_at      timestamptz not null
);
create index if not exists ix_location_check_visit on location_check (visit_id) where visit_id is not null;
create index if not exists ix_location_check_created on location_check (facility_code, created_at);
