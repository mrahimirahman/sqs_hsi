-- Ticket series per issuing location and configurable priority categories (REQ-38, ADR-0018, docs/spec/02 §8).
-- The letter of a ticket names a series (a counter group at one location), not a priority level.

-- ---- issuing locations ------------------------------------------------------------------------------------
CREATE TABLE issuing_location (
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    code                varchar(32)  NOT NULL,
    name_bm             varchar(128) NOT NULL,
    name_en             varchar(128) NOT NULL,
    own_numbering       boolean      NOT NULL DEFAULT false,   -- issues its own numbers even when the facility keeps one number all day
    active              boolean      NOT NULL DEFAULT true,
    PRIMARY KEY (facility_code, code)
);
ALTER TABLE facility ADD COLUMN default_location varchar(32);   -- used when the caller has no location (counter, HIS, clinics)
ALTER TABLE station  ADD COLUMN location_code    varchar(32);   -- the location whose numbers this station's own check-ins use
ALTER TABLE device   ADD COLUMN location_code    varchar(32);   -- kiosks issue numbers for their location

-- ---- series and their selection rules ---------------------------------------------------------------------
CREATE TABLE ticket_series (
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    code                varchar(4)   NOT NULL,                  -- letter(s) printed on the ticket, unique per facility
    location_code       varchar(32)  NOT NULL,
    name_bm             varchar(64)  NOT NULL,
    name_en             varchar(64)  NOT NULL,
    counters_bm         varchar(64),                            -- e.g. "Kaunter 1–4", printed on the slip
    counters_en         varchar(64),
    digits              integer      NOT NULL DEFAULT 4 CHECK (digits BETWEEN 2 AND 6),
    ordering            varchar(16)  NOT NULL DEFAULT 'WEIGHTED', -- WEIGHTED (spec/02 §3) or FIFO
    active              boolean      NOT NULL DEFAULT true,
    sort_order          integer      NOT NULL DEFAULT 0,
    PRIMARY KEY (facility_code, code),
    FOREIGN KEY (facility_code, location_code) REFERENCES issuing_location(facility_code, code)
);

CREATE TABLE ticket_series_rule (
    id                  uuid         PRIMARY KEY,
    facility_code       varchar(16)  NOT NULL REFERENCES facility(code),
    location_code       varchar(32)  NOT NULL,
    kind                varchar(16)  NOT NULL,                  -- CATEGORY, DEPARTMENT, REDIRECT, DEFAULT
    series_code         varchar(4),                             -- null for REDIRECT
    match_values        varchar(2000) NOT NULL DEFAULT '',      -- comma list: category codes, or station ids / HIS codes / department names
    rank                integer      NOT NULL DEFAULT 100,      -- lower first; first match wins
    message_bm          varchar(255),                           -- REDIRECT message
    message_en          varchar(255),
    active              boolean      NOT NULL DEFAULT true,
    note                varchar(255),
    FOREIGN KEY (facility_code, location_code) REFERENCES issuing_location(facility_code, code),
    FOREIGN KEY (facility_code, series_code) REFERENCES ticket_series(facility_code, code)
);
CREATE INDEX ix_series_rule_location ON ticket_series_rule(facility_code, location_code, rank);

-- a counter with series assigned calls only those series (spec/02 §8.4); empty = any
ALTER TABLE service_point ADD COLUMN series_codes varchar(64) NOT NULL DEFAULT '';

-- ---- tickets carry a series instead of a fixed prefix -----------------------------------------------------
ALTER TABLE ticket_sequence RENAME COLUMN prefix TO series_code;
ALTER TABLE ticket_sequence ALTER COLUMN series_code TYPE varchar(4);
ALTER TABLE queue_entry RENAME COLUMN prefix TO series_code;
ALTER TABLE queue_entry ALTER COLUMN series_code TYPE varchar(4);
ALTER TABLE queue_entry ALTER COLUMN ticket_no TYPE varchar(12);
ALTER TABLE queue_entry ADD COLUMN category varchar(16) NOT NULL DEFAULT 'STANDARD';
ALTER TABLE visit ALTER COLUMN ticket_no TYPE varchar(12);
ALTER TABLE visit ADD COLUMN series_code varchar(4);
ALTER TABLE visit ADD COLUMN issuing_location varchar(32);

-- ---- patient data used by category rules -------------------------------------------------------------------
ALTER TABLE patient ADD COLUMN nationality varchar(3);           -- HIS nation_code; ELDERLY needs a citizen (blue IC)

-- ---- priority categories become rule-driven ---------------------------------------------------------------
ALTER TABLE priority_category DROP COLUMN prefix;
ALTER TABLE priority_category ADD COLUMN rank           integer     NOT NULL DEFAULT 100;  -- evaluation order, lower first
ALTER TABLE priority_category ADD COLUMN citizen_only   boolean     NOT NULL DEFAULT false;
ALTER TABLE priority_category ADD COLUMN his_flag       varchar(32);                       -- matches a HIS patient flag
ALTER TABLE priority_category ADD COLUMN declarable     boolean     NOT NULL DEFAULT false; -- patient may declare it at the kiosk
ALTER TABLE priority_category ADD COLUMN requires_proof boolean     NOT NULL DEFAULT false; -- counter checks a card or book (EC-23)
ALTER TABLE priority_category ADD COLUMN label_bm       varchar(64);
ALTER TABLE priority_category ADD COLUMN label_en       varchar(64);
ALTER TABLE priority_category ALTER COLUMN source TYPE varchar(24);

-- ============================================================================================================
-- Seed: Hospital Sultan Ismail, from the registration counter card ("Pangkal No 1–3", 8 Dec 2026)
-- ============================================================================================================
UPDATE priority_category SET rank = 999, label_bm = 'Standard',    label_en = 'Standard'                  WHERE facility_code = 'HSI' AND code = 'STANDARD';
UPDATE priority_category SET rank = 20,  label_bm = 'Warga emas',  label_en = 'Senior citizen', citizen_only = true, requires_proof = true WHERE facility_code = 'HSI' AND code = 'ELDERLY';
UPDATE priority_category SET rank = 10,  label_bm = 'OKU',         label_en = 'Person with disability', his_flag = 'OKU', requires_proof = true WHERE facility_code = 'HSI' AND code = 'OKU';
UPDATE priority_category SET rank = 50,  label_bm = 'Mengandung',  label_en = 'Pregnant',  his_flag = 'PREGNANT', active = true WHERE facility_code = 'HSI' AND code = 'PREGNANT';
UPDATE priority_category SET rank = 0,   label_bm = 'Segera',      label_en = 'Urgent'                    WHERE facility_code = 'HSI' AND code = 'URGENT';
INSERT INTO priority_category (facility_code, code, weight, source, min_age, rank, his_flag, declarable, requires_proof, label_bm, label_en) VALUES
('HSI', 'PENSIONER',   1.00, 'HIS_ENTITLEMENT', NULL, 30, 'PENSIONER',   false, true, 'Pesara',         'Pensioner'),
('HSI', 'BLOOD_DONOR', 1.00, 'COUNTER_CARD',    NULL, 40, 'BLOOD_DONOR', true,  true, 'Penderma darah', 'Blood donor');

INSERT INTO issuing_location (facility_code, code, name_bm, name_en, own_numbering) VALUES
('HSI', 'REG-MAIN', 'Dewan pendaftaran utama', 'Main registration hall', false),
('HSI', 'DENTAL',   'Pendaftaran pergigian (tingkat bawah)', 'Dental registration (downstairs)', true);
UPDATE facility SET default_location = 'REG-MAIN' WHERE code = 'HSI';
UPDATE station  SET location_code = 'REG-MAIN' WHERE id = 'REG-01';
UPDATE device   SET location_code = 'REG-MAIN' WHERE id = 'kiosk-1';

INSERT INTO ticket_series (facility_code, code, location_code, name_bm, name_en, counters_bm, counters_en, digits, ordering, sort_order) VALUES
('HSI', 'A', 'REG-MAIN', 'Pangkal 1', 'Series 1', 'Kaunter 1–4',  'Counters 1–4',  4, 'WEIGHTED', 1),
('HSI', 'B', 'REG-MAIN', 'Pangkal 2', 'Series 2', 'Kaunter 5–7',  'Counters 5–7',  4, 'WEIGHTED', 2),
('HSI', 'C', 'REG-MAIN', 'Pangkal 3', 'Series 3', 'Kaunter 8–10', 'Counters 8–10', 4, 'FIFO',     3),
('HSI', 'D', 'DENTAL',   'Pergigian', 'Dental',   'Kaunter pergigian', 'Dental counter', 4, 'WEIGHTED', 4);

INSERT INTO ticket_series_rule (id, facility_code, location_code, kind, series_code, match_values, rank, message_bm, message_en, note) VALUES
(gen_random_uuid(), 'HSI', 'REG-MAIN', 'CATEGORY', 'C',
 'ELDERLY,OKU,PENSIONER,BLOOD_DONOR', 10, NULL, NULL, 'Pangkal 3: warga emas, OKU, pesara, penderma darah (yellow-card sticker today)'),
(gen_random_uuid(), 'HSI', 'REG-MAIN', 'REDIRECT', NULL,
 'DENTAL,PERGIGIAN,ORAL SURGERY', 20,
 'Pesakit pergigian: sila daftar terus di kaunter pergigian, tingkat bawah.',
 'Dental patients: please register at the dental counter downstairs.', 'Card: "Dental terus daftar bawah"'),
(gen_random_uuid(), 'HSI', 'REG-MAIN', 'DEPARTMENT', 'A',
 'CLN-ORT,ORT-OPD,Orthopaedics,CLN-EYE,EYE-OPD,Ophthalmology,ORTHO,WOUND,STO,SPINE,SPORT INJECTION,XOA,SURGICAL,SFUC,SURGEON,PLASTIK,UROLOGY,ERCP,SCOPE,BREAST,EUS,BURN UNIT,FISIO,REHAB,OCT,OCC,DIET,NUTRITION,ONCO,CT-SIMULASI,CHEMO,DAYCARE,RADIOTERAPI,DC,PDC,OPHTAL,KULIT,DERM,SKIN,PHOTO THERAPY',
 30, NULL, NULL, 'Pangkal 1, counters 1–4'),
(gen_random_uuid(), 'HSI', 'REG-MAIN', 'DEPARTMENT', 'B',
 'CLN-MED,MED-OPD,Medicine,CLN-OG,OG-OPD,Obstetrics & Gynae,PEADS,KANAK2,MOC,DMC,CDC,NEONATE,RENAL,NEURO PEADS,ENT,SPEECH,AUDIO,BSER,ORAL,IMC,MEDICAL,MOPD,GASTRO,CARDIO,GERI,MTAC,XRAY,RADIOLOGI,CT-SCAN,MAMOGRAM,MRI,HEMODIALISIS,CAPD,NEPHRO,SCOG,O&G,GYNAE,PAC,BIUS,ANAEST,PAIN,APS,PSY,KAUNSELING,TCM,WARD REVIEW,CHEST PAIN',
 30, NULL, NULL, 'Pangkal 2, counters 5–7'),
(gen_random_uuid(), 'HSI', 'REG-MAIN', 'DEFAULT', 'A', '', 90, NULL, NULL, 'Walk-ins and unmapped departments until OQ-18'),
(gen_random_uuid(), 'HSI', 'DENTAL',   'DEFAULT', 'D', '', 90, NULL, NULL, 'Dental registration issues its own numbers');

-- registration counters 1–10 at the main hall, partitioned by series
INSERT INTO service_point (id, station_id, label, kind, sort_order) VALUES
('REG-C5', 'REG-01', 'Counter 5', 'COUNTER', 5), ('REG-C6', 'REG-01', 'Counter 6', 'COUNTER', 6),
('REG-C7', 'REG-01', 'Counter 7', 'COUNTER', 7), ('REG-C8', 'REG-01', 'Counter 8', 'COUNTER', 8),
('REG-C9', 'REG-01', 'Counter 9', 'COUNTER', 9), ('REG-C10', 'REG-01', 'Counter 10', 'COUNTER', 10);
UPDATE service_point SET series_codes = 'A' WHERE id IN ('REG-C1', 'REG-C2', 'REG-C3', 'REG-C4');
UPDATE service_point SET series_codes = 'B' WHERE id IN ('REG-C5', 'REG-C6', 'REG-C7');
UPDATE service_point SET series_codes = 'C' WHERE id IN ('REG-C8', 'REG-C9', 'REG-C10');
UPDATE station SET waiting_capacity = 120 WHERE id = 'REG-01';

-- Optional journey rule: registration counter before any other station (today's HSI practice). Off by default so the
-- kiosk → clinic demo stays one step; switch it on with PUT /api/v1/admin/rules/{id} (API-A03).
ALTER TABLE sequencing_rule DROP CONSTRAINT IF EXISTS sequencing_rule_type_check;
INSERT INTO sequencing_rule (id, facility_code, type, config, priority, active, note) VALUES
(gen_random_uuid(), 'HSI', 'FIRST', '{"station_type":"REGISTRATION","channels":["KIOSK","SELF_QR"]}', 5, false,
 'Registration counter first, at the counters of the ticket''s series');
