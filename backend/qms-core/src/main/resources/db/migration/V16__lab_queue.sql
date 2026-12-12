-- Lab (blood-draw) queue slice, Phase 2 "Lab" (docs/spec/00 §3, 03 §3.1, 05 MSG-04 / MSG-09).
-- A lab order from the HIS (MSG-04, ORM_O01) is one his_order row of kind LAB; this table holds what the lab queue
-- needs on top of it: the tests to draw (codes and names only, never results), fasting, whether the clinic waits for
-- the result, where the step goes in the journey, and the collection and result-ready times.

create table if not exists lab_order (
    id                  uuid         primary key references his_order(id) on delete cascade,
    fasting             boolean      not null default false,
    -- true: "pre-clinic blood test" ordered in advance, lab before the clinic; false: after the clinic; null: not stated
    pre_clinic          boolean,
    -- the dependent clinic step stays PLANNED after collection until MSG-09 his.lab.result_ready arrives
    wait_for_result     boolean      not null default false,
    priority            varchar(16)  not null default 'ROUTINE',   -- ROUTINE, URGENT
    his_appt_id         varchar(64),
    -- BEFORE_CLINIC or AFTER_CLINIC, decided once by the journey engine when the order meets the journey
    placement           varchar(16),
    collected_at        timestamptz,
    collected_by        varchar(64),
    result_ready_at     timestamptz,
    created_at          timestamptz  not null default now(),
    updated_at          timestamptz  not null default now()
);
create index if not exists ix_lab_order_result on lab_order (result_ready_at);

-- Tests of an order in HIS order: code and name (e.g. FBC "Full blood count"). No values or results.
create table if not exists lab_order_test (
    lab_order_id        uuid         not null references lab_order(id) on delete cascade,
    seq                 integer      not null,
    code                varchar(32)  not null,
    name                varchar(120) not null,
    primary key (lab_order_id, seq)
);

-- The "lab before clinic" rule learns where a lab ordered during the consultation goes: AFTER (default, the patient
-- goes to the lab once the doctor is done) or BEFORE (back to the lab first). A pre-clinic order always goes before.
update sequencing_rule
   set config = config || '{"during_consultation":"AFTER"}'::jsonb
 where type = 'DEPENDENCY' and config->>'before' = 'LAB' and not (config ? 'during_consultation');

-- A TV at the blood lab waiting area; the dev key follows the other seed TVs (sha256 of dev-tv-lab).
insert into device (id, facility_code, kind, label, station_ids, service_point_id, api_key_hash)
select 'tv-lab', 'HSI', 'TV', 'TV, blood lab', 'LAB-01', null, encode(sha256('dev-tv-lab'::bytea), 'hex')
 where not exists (select 1 from device where id = 'tv-lab')
   and exists (select 1 from facility where code = 'HSI');
