-- Family group (REQ-62, docs/spec/02 §13): visits registered together by one guardian (a parent with two children).
-- Each child keeps their own patient, visit, ticket and tracker link; the group only links the visits so that
-- the queue keeps them adjacent, the room that finished one member takes the next, and the tracker shows all of them.

create table if not exists visit_group (
    id              uuid         primary key,
    facility_code   varchar(16)  not null references facility(code),
    service_date    date         not null,
    channel         varchar(16)  not null,              -- KIOSK, SELF_QR, COUNTER: where the group was started
    created_at      timestamptz  not null default now()
);

alter table visit add column if not exists group_id uuid references visit_group(id);
create index if not exists ix_visit_group on visit (group_id) where group_id is not null;

-- A self-payment started for a family member remembers which visit's group it joins once the number is issued.
alter table payment_intent add column if not exists group_visit_id uuid references visit(id);
