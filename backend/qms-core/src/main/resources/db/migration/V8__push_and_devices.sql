-- Web Push subscriptions and the notification log (docs/spec/07, API-P07, API-I02..I04), device heartbeat (API-D09, API-A06).

create table if not exists push_subscription (
    id              uuid primary key,
    visit_id        uuid not null references visit (id),
    endpoint        text not null unique,
    p256dh          text not null,
    auth            text not null,
    language        varchar(5) not null default 'ms',
    tracker_url     text not null,
    user_agent      varchar(200),
    created_at      timestamptz not null,
    last_success_at timestamptz,
    failures        int not null default 0
);
create index if not exists ix_push_subscription_visit on push_subscription (visit_id);

-- One row per delivery attempt; carries the visit id and ticket only, never a name or phone (docs/spec/08 §6).
create table if not exists notification (
    id              uuid primary key,
    visit_id        uuid not null,
    kind            varchar(30) not null,
    channel         varchar(10) not null,
    status          varchar(12) not null,
    subscription_id uuid,
    detail          varchar(300),
    created_at      timestamptz not null
);
create index if not exists ix_notification_visit on notification (visit_id, created_at desc);
create index if not exists ix_notification_created on notification (created_at desc);

-- Device heartbeat (API-D09): what the monitor shows per kiosk, TV, door display or edge node.
alter table device add column if not exists version varchar(40);
alter table device add column if not exists online_since timestamptz;
alter table device add column if not exists heartbeat_at timestamptz;
alter table device add column if not exists last_errors varchar(1000);
alter table device add column if not exists created_at timestamptz;
alter table device add column if not exists updated_at timestamptz;
