-- Self-check-in with payment (REQ-39..42, ADR-0019, docs/spec/13): the kiosk asks the HIS to open the encounter and
-- compute the fee, the fee is collected through iPayment, and the queue number is issued only when the fee is zero or
-- the payment is confirmed.
ALTER TABLE issuing_location ADD COLUMN self_payment_enabled boolean NOT NULL DEFAULT false;  -- per location switch (13 §4)
ALTER TABLE visit ADD COLUMN self_paid        boolean NOT NULL DEFAULT false;  -- encounter opened and fee settled (or exempt) at self-check-in: no registration counter step
ALTER TABLE visit ADD COLUMN his_encounter_id varchar(64);

-- One intent per self-check-in attempt (13 §6). The tracker token is issued on demand, never stored here.
CREATE TABLE payment_intent (
    id                  uuid          PRIMARY KEY,
    facility_code       varchar(16)   NOT NULL REFERENCES facility(code),
    patient_id          uuid          NOT NULL REFERENCES patient(id),
    service_date        date          NOT NULL,
    location_code       varchar(32)   NOT NULL,
    language            varchar(4)    NOT NULL DEFAULT 'ms',
    channel             varchar(16)   NOT NULL,               -- KIOSK or PHONE
    device_id           varchar(64),
    declared_categories text,                                 -- comma-separated, applied at check-in
    his_appt_id         varchar(64),
    his_encounter_id    varchar(64),
    his_bill_id         varchar(64),
    payment_category    varchar(16),
    amount              numeric(10,2) NOT NULL DEFAULT 0,
    currency            varchar(3)    NOT NULL DEFAULT 'MYR',
    state               varchar(16)   NOT NULL,               -- CREATED, NOT_REQUIRED, PENDING, PAID, RECORDED, RECORD_FAILED, FAILED, CANCELLED, EXPIRED
    gateway_ref         varchar(64),
    pay_url             text,
    receipt_no          varchar(64),
    visit_id            uuid REFERENCES visit(id),
    attempts            int           NOT NULL DEFAULT 0,     -- HIS-02 attempts (RECORD_FAILED retry)
    last_error          text,
    paid_at             timestamptz,
    expires_at          timestamptz,
    created_at          timestamptz   NOT NULL DEFAULT now(),
    updated_at          timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX ix_payment_intent_patient_date ON payment_intent(patient_id, service_date);
CREATE INDEX ix_payment_intent_open ON payment_intent(state) WHERE state IN ('PENDING', 'PAID', 'RECORD_FAILED');
CREATE UNIQUE INDEX ux_payment_intent_gateway ON payment_intent(gateway_ref) WHERE gateway_ref IS NOT NULL;
