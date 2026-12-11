-- Staff operations and patient presence (docs/spec/02 §4 and §6, spec/04 API-S09..S14, API-P05, API-P06, API-P11, API-A15).

-- "I'm on my way": the patient's acknowledgement of a call, shown to the counter as a hint (API-P06).
alter table queue_entry add column if not exists on_my_way_at timestamptz;

-- One rating per visit after it is complete (API-P11, REQ-10). No free text beyond a short comment, no identity.
create table if not exists feedback (
    visit_id   uuid primary key references visit (id),
    score      smallint not null check (score between 1 and 5),
    comment    varchar(280),
    created_at timestamptz not null
);

-- The audit trail is read newest first (API-A15).
create index if not exists ix_audit_log_at on audit_log (at desc);
