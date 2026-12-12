-- Room on break, "Rehat" (docs/spec/04 API-S23, API-S24, EV-15, EV-16): a staffed service point pauses calling for a while.
-- While paused_at is set, call-next at the point answers 409 SERVICE_POINT_PAUSED and the door display shows "Rehat".
-- Unlike status CLOSED (an admin setting), a pause is a staff command and is cleared by resume.
alter table service_point add column if not exists paused_at timestamptz;
alter table service_point add column if not exists paused_by varchar(64);
alter table service_point add column if not exists pause_reason varchar(120);
