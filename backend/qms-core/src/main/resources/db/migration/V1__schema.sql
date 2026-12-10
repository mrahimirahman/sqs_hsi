-- QMS core schema, walking skeleton (docs/spec/01-domain-model.md). PostgreSQL 16.
-- Timestamps are timestamptz; service_date is the facility's local date.

CREATE TABLE facility (
    code                varchar(16)  PRIMARY KEY,
    name_en             varchar(128) NOT NULL,
    name_bm             varchar(128) NOT NULL,
    timezone            varchar(64)  NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
    geofence_lat        double precision,
    geofence_lng        double precision,
    geofence_radius_m   integer      NOT NULL DEFAULT 300,
    ticket_scope        varchar(16)  NOT NULL DEFAULT 'FACILITY',
    created_at          timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE station (
    id                  varchar(32)  PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    his_code            varchar(64),
    type                varchar(16)  NOT NULL,            -- LAB, CLINIC, BILLING, PHARMACY, REGISTRATION
    name_en             varchar(128) NOT NULL,
    name_bm             varchar(128) NOT NULL,
    department          varchar(64),
    opens_at            time,
    closes_at           time,
    waiting_capacity    integer      NOT NULL DEFAULT 50,
    status              varchar(16)  NOT NULL DEFAULT 'OPEN', -- OPEN, PAUSED, CLOSED
    check_in_window_min integer,
    default_service_min integer      NOT NULL DEFAULT 8,
    poster_qr_secret    varchar(64),
    sort_order          integer      NOT NULL DEFAULT 0
);
CREATE INDEX ix_station_facility ON station(facility_code);

CREATE TABLE service_point (
    id                  varchar(32)  PRIMARY KEY,
    station_id          varchar(32)  NOT NULL REFERENCES station(id),
    label               varchar(64)  NOT NULL,
    kind                varchar(16)  NOT NULL,            -- ROOM, COUNTER
    status              varchar(16)  NOT NULL DEFAULT 'OPEN',
    implicit_serve_start boolean     NOT NULL DEFAULT true,
    current_staff_id    varchar(64),
    current_entry_id    uuid,
    sort_order          integer      NOT NULL DEFAULT 0
);
CREATE INDEX ix_service_point_station ON service_point(station_id);

CREATE TABLE priority_category (
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    code                varchar(16)  NOT NULL,            -- STANDARD, ELDERLY, OKU, PREGNANT, URGENT
    prefix              varchar(1)      NOT NULL,            -- A, P, U
    weight              numeric(4,2) NOT NULL,
    source              varchar(16)  NOT NULL,            -- DEFAULT, HIS_AGE, HIS_FLAG, COUNTER, CLINICAL
    min_age             integer,
    active              boolean      NOT NULL DEFAULT true,
    PRIMARY KEY (facility_code, code)
);

CREATE TABLE sequencing_rule (
    id                  uuid         PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    type                varchar(32)  NOT NULL,            -- DEPENDENCY, LAST, CONDITIONAL, LOAD_BALANCE, VIRTUAL_QUEUE
    config              jsonb        NOT NULL,
    priority            integer      NOT NULL,
    active              boolean      NOT NULL DEFAULT true,
    note                varchar(255)
);

CREATE TABLE device (
    id                  varchar(32)  PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    kind                varchar(16)  NOT NULL,            -- KIOSK, TV, DOOR, EDGE
    label               varchar(64)  NOT NULL,
    station_ids         varchar(255),                     -- comma separated station ids served (TV, kiosk)
    service_point_id    varchar(32)  REFERENCES service_point(id),
    api_key_hash        varchar(64)  NOT NULL,            -- sha256 hex of the key
    allowed_ip          varchar(64),
    last_seen_at        timestamptz,
    status              varchar(16)  NOT NULL DEFAULT 'ACTIVE'
);

CREATE TABLE patient (
    id                  uuid         PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    mrn                 varchar(32)  NOT NULL,
    ic_hash             varchar(64),
    name_enc            text,
    dob                 date,
    sex                 varchar(1),
    phone_enc           text,
    priority_flags      varchar(64)  NOT NULL DEFAULT '', -- comma separated: ELDERLY, OKU, PREGNANT
    source_message_id   varchar(64),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    UNIQUE (facility_code, mrn)
);

CREATE TABLE appointment (
    id                  uuid         PRIMARY KEY,
    his_appt_id         varchar(64)  NOT NULL UNIQUE,
    patient_id          uuid         NOT NULL REFERENCES patient(id),
    station_id          varchar(32)  NOT NULL REFERENCES station(id),
    scheduled_at        timestamptz  NOT NULL,
    service_date        date         NOT NULL,
    status              varchar(24)  NOT NULL DEFAULT 'SCHEDULED',
    confirmation        varchar(24)  NOT NULL DEFAULT 'NONE',
    superseded_by       varchar(64),
    source_message_id   varchar(64),
    source_occurred_at  timestamptz,
    updated_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_appointment_patient_date ON appointment(patient_id, service_date);

CREATE TABLE his_order (
    id                  uuid         PRIMARY KEY,
    his_order_id        varchar(64)  NOT NULL UNIQUE,
    patient_id          uuid         NOT NULL REFERENCES patient(id),
    kind                varchar(16)  NOT NULL,            -- LAB, PRESCRIPTION, CHARGE
    station_id          varchar(32)  REFERENCES station(id),
    items_count         integer      NOT NULL DEFAULT 0,
    status              varchar(16)  NOT NULL DEFAULT 'ACTIVE',
    issued_at           timestamptz  NOT NULL,
    service_date        date         NOT NULL,
    source_message_id   varchar(64),
    source_occurred_at  timestamptz
);
CREATE INDEX ix_his_order_patient_date ON his_order(patient_id, service_date);

CREATE TABLE visit (
    id                  uuid         PRIMARY KEY,
    patient_id          uuid         NOT NULL REFERENCES patient(id),
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    service_date        date         NOT NULL,
    status              varchar(16)  NOT NULL,            -- PLANNED, CHECKED_IN, IN_PROGRESS, COMPLETED, ABANDONED, CANCELLED
    check_in_channel    varchar(16),
    priority_category   varchar(16)  NOT NULL DEFAULT 'STANDARD',
    urgent              boolean      NOT NULL DEFAULT false,
    presence            varchar(16)  NOT NULL DEFAULT 'PHYSICAL',
    language            varchar(4)   NOT NULL DEFAULT 'ms',
    ticket_no           varchar(8),
    companion_phone_enc text,
    opened_at           timestamptz,
    closed_at           timestamptz,
    feedback_score      smallint,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    version             bigint       NOT NULL DEFAULT 0
);
-- INV-1: one open visit per patient per facility per day
CREATE UNIQUE INDEX ux_visit_open ON visit(patient_id, facility_code, service_date)
    WHERE status IN ('PLANNED', 'CHECKED_IN', 'IN_PROGRESS');
CREATE INDEX ix_visit_facility_date ON visit(facility_code, service_date);

CREATE TABLE journey_step (
    id                  uuid         PRIMARY KEY,
    visit_id            uuid         NOT NULL REFERENCES visit(id),
    station_id          varchar(32)  NOT NULL REFERENCES station(id),
    seq                 integer      NOT NULL,
    origin              varchar(16)  NOT NULL,            -- APPOINTMENT, RULE, HIS_ORDER, STAFF
    appointment_id      uuid         REFERENCES appointment(id),
    his_order_id        uuid         REFERENCES his_order(id),
    status              varchar(16)  NOT NULL,            -- PLANNED, READY, ACTIVE, DONE, SKIPPED, CANCELLED
    allow_early_by      varchar(64),
    started_at          timestamptz,
    ended_at            timestamptz,
    UNIQUE (visit_id, station_id)
);
CREATE INDEX ix_journey_step_visit ON journey_step(visit_id);

CREATE TABLE journey_step_dependency (
    step_id             uuid         NOT NULL REFERENCES journey_step(id) ON DELETE CASCADE,
    depends_on_step_id  uuid         NOT NULL REFERENCES journey_step(id) ON DELETE CASCADE,
    PRIMARY KEY (step_id, depends_on_step_id)
);

-- INV-3: numbering per facility, day and prefix; the row is locked during allocation
CREATE TABLE ticket_sequence (
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    service_date        date         NOT NULL,
    prefix              varchar(1)      NOT NULL,
    last_no             integer      NOT NULL DEFAULT 0,
    PRIMARY KEY (facility_code, service_date, prefix)
);

CREATE TABLE queue_entry (
    id                  uuid         PRIMARY KEY,
    visit_id            uuid         NOT NULL REFERENCES visit(id),
    step_id             uuid         NOT NULL UNIQUE REFERENCES journey_step(id),
    station_id          varchar(32)  NOT NULL REFERENCES station(id),
    ticket_no           varchar(8)   NOT NULL,
    prefix              varchar(1)      NOT NULL,
    weight              numeric(4,2) NOT NULL,
    presence            varchar(16)  NOT NULL DEFAULT 'PHYSICAL',
    status              varchar(16)  NOT NULL,            -- WAITING, CALLED, SKIPPED, NO_SHOW, SERVING, DONE, TRANSFERRED, CANCELLED
    joined_at           timestamptz  NOT NULL,
    call_count          integer      NOT NULL DEFAULT 0,
    last_called_at      timestamptz,
    service_point_id    varchar(32)  REFERENCES service_point(id),
    pharmacy_stage      varchar(16),                      -- SCREENING, PREPARATION, READY, DISPENSED (PHARMACY only)
    held                boolean      NOT NULL DEFAULT false,
    held_since          timestamptz,
    five_left_sent      boolean      NOT NULL DEFAULT false,
    served_start        timestamptz,
    served_end          timestamptz,
    transferred_to      uuid,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    updated_at          timestamptz  NOT NULL DEFAULT now(),
    version             bigint       NOT NULL DEFAULT 0
);
CREATE INDEX ix_queue_entry_station_status ON queue_entry(station_id, status);
CREATE INDEX ix_queue_entry_visit ON queue_entry(visit_id);

CREATE TABLE call_event (
    id                  bigserial    PRIMARY KEY,
    entry_id            uuid         NOT NULL REFERENCES queue_entry(id),
    visit_id            uuid         NOT NULL,
    station_id          varchar(32)  NOT NULL,
    type                varchar(16)  NOT NULL,            -- CALL, RECALL, SKIP, NO_SHOW, SERVE_START, SERVE_END, TRANSFER, HOLD, RELEASE, REINSTATE
    staff_id            varchar(64),
    acting_location     varchar(64),
    service_point_id    varchar(32),
    at                  timestamptz  NOT NULL,
    note                varchar(255)
);
CREATE INDEX ix_call_event_station_at ON call_event(station_id, at);
CREATE INDEX ix_call_event_entry ON call_event(entry_id);

CREATE TABLE patient_token (
    token_hash          varchar(64)  PRIMARY KEY,
    scope               varchar(16)  NOT NULL,            -- VISIT, APPOINTMENT
    visit_id            uuid         REFERENCES visit(id),
    appointment_id      uuid         REFERENCES appointment(id),
    issued_via          varchar(16)  NOT NULL,
    expires_at          timestamptz  NOT NULL,
    revoked             boolean      NOT NULL DEFAULT false,
    created_at          timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_patient_token_visit ON patient_token(visit_id);

-- ADR-0005: single event source; seq is the SSE id (INV-11)
CREATE TABLE outbox_event (
    seq                 bigserial    PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL,
    event_type          varchar(64)  NOT NULL,
    aggregate_type      varchar(32)  NOT NULL,
    aggregate_id        varchar(64)  NOT NULL,
    station_id          varchar(32),
    service_point_id    varchar(32),
    visit_id            uuid,
    payload             jsonb        NOT NULL,
    created_at          timestamptz  NOT NULL DEFAULT now(),
    published_at        timestamptz
);
CREATE INDEX ix_outbox_unpublished ON outbox_event(seq) WHERE published_at IS NULL;
CREATE INDEX ix_outbox_station ON outbox_event(station_id, seq);
CREATE INDEX ix_outbox_visit ON outbox_event(visit_id, seq);

CREATE TABLE audit_log (
    id                  bigserial    PRIMARY KEY,
    at                  timestamptz  NOT NULL DEFAULT now(),
    actor_type          varchar(16)  NOT NULL,            -- STAFF, DEVICE, PATIENT_TOKEN, SYSTEM, HIS
    actor_id            varchar(64),
    acting_user         varchar(64),
    acting_location     varchar(64),
    action              varchar(64)  NOT NULL,
    target_type         varchar(32),
    target_id           varchar(64),
    before_state        jsonb,
    after_state         jsonb,
    request_id          varchar(64)
);
CREATE INDEX ix_audit_log_at ON audit_log(at);

CREATE TABLE integration_message (
    id                  uuid         PRIMARY KEY,
    direction           varchar(4)   NOT NULL,            -- IN, OUT
    msg_type            varchar(32)  NOT NULL,
    control_id          varchar(64)  NOT NULL,
    received_at         timestamptz  NOT NULL DEFAULT now(),
    status              varchar(16)  NOT NULL,            -- RECEIVED, APPLIED, DUPLICATE, FAILED, DEAD_LETTER, SENT, ACKED
    retries             integer      NOT NULL DEFAULT 0,
    error               varchar(500),
    reference_text      varchar(255),
    payload             jsonb,
    UNIQUE (direction, control_id)
);
CREATE INDEX ix_integration_message_received ON integration_message(received_at);

CREATE TABLE idempotency_key (
    key                 varchar(64)  PRIMARY KEY,
    request_hash        varchar(64)  NOT NULL,
    status              integer      NOT NULL,
    body                text,
    created_at          timestamptz  NOT NULL DEFAULT now()
);
