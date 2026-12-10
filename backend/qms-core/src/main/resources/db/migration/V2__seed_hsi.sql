-- Seed for Hospital Sultan Ismail: stations, service points, priority categories, rules and dev devices
-- (canonical dataset, docs/spec/01 §7). Patients and appointments come from the HIS adapter (mock in the skeleton).

INSERT INTO facility (code, name_en, name_bm, timezone, geofence_lat, geofence_lng, geofence_radius_m, ticket_scope)
VALUES ('HSI', 'Hospital Sultan Ismail', 'Hospital Sultan Ismail', 'Asia/Kuala_Lumpur', 1.5083, 103.7986, 300, 'FACILITY');

INSERT INTO station (id, facility_code, his_code, type, name_en, name_bm, department, opens_at, closes_at, waiting_capacity, status, default_service_min, sort_order) VALUES
('REG-01', 'HSI', 'REG',     'REGISTRATION', 'Registration',          'Pendaftaran',            'Registration',        '07:00', '17:00', 40, 'OPEN', 4, 0),
('LAB-01', 'HSI', 'LAB-OPD', 'LAB',          'Blood lab',             'Makmal darah',           'Pathology',           '07:30', '16:30', 60, 'OPEN', 6, 1),
('CLN-ORT','HSI', 'ORT-OPD', 'CLINIC',       'Orthopaedic clinic',    'Klinik Ortopedik',       'Orthopaedics',        '08:00', '13:00', 45, 'OPEN', 12, 2),
('CLN-MED','HSI', 'MED-OPD', 'CLINIC',       'Medical clinic',        'Klinik Perubatan',       'Medicine',            '08:00', '16:00', 70, 'OPEN', 12, 3),
('CLN-EYE','HSI', 'EYE-OPD', 'CLINIC',       'Eye clinic',            'Klinik Mata',            'Ophthalmology',       '08:00', '13:00', 30, 'OPEN', 10, 4),
('CLN-OG', 'HSI', 'OG-OPD',  'CLINIC',       'O&G clinic',            'Klinik O&G',             'Obstetrics & Gynae',  '08:00', '13:00', 30, 'OPEN', 12, 5),
('BIL-01', 'HSI', 'BILL',    'BILLING',      'Billing counter',       'Kaunter Hasil',          'Finance',             '08:00', '16:30', 40, 'OPEN', 4, 6),
('PHM-OP', 'HSI', 'PHM-OPD', 'PHARMACY',     'Outpatient pharmacy',   'Farmasi pesakit luar',   'Pharmacy',            '08:00', '17:00', 80, 'OPEN', 3, 7);

INSERT INTO service_point (id, station_id, label, kind, sort_order) VALUES
('REG-C1', 'REG-01', 'Counter 1', 'COUNTER', 1), ('REG-C2', 'REG-01', 'Counter 2', 'COUNTER', 2),
('REG-C3', 'REG-01', 'Counter 3', 'COUNTER', 3), ('REG-C4', 'REG-01', 'Counter 4', 'COUNTER', 4),
('LAB-C1', 'LAB-01', 'Counter 1', 'COUNTER', 1), ('LAB-C2', 'LAB-01', 'Counter 2', 'COUNTER', 2),
('LAB-C3', 'LAB-01', 'Counter 3', 'COUNTER', 3), ('LAB-C4', 'LAB-01', 'Counter 4', 'COUNTER', 4),
('LAB-C5', 'LAB-01', 'Counter 5', 'COUNTER', 5), ('LAB-C6', 'LAB-01', 'Counter 6', 'COUNTER', 6),
('ORT-R1', 'CLN-ORT', 'Room 1', 'ROOM', 1), ('ORT-R2', 'CLN-ORT', 'Room 2', 'ROOM', 2),
('ORT-R3', 'CLN-ORT', 'Room 3', 'ROOM', 3), ('ORT-R4', 'CLN-ORT', 'Room 4', 'ROOM', 4),
('ORT-R5', 'CLN-ORT', 'Room 5', 'ROOM', 5),
('MED-R1', 'CLN-MED', 'Room 1', 'ROOM', 1), ('MED-R2', 'CLN-MED', 'Room 2', 'ROOM', 2),
('MED-R3', 'CLN-MED', 'Room 3', 'ROOM', 3), ('MED-R4', 'CLN-MED', 'Room 4', 'ROOM', 4),
('MED-R5', 'CLN-MED', 'Room 5', 'ROOM', 5), ('MED-R6', 'CLN-MED', 'Room 6', 'ROOM', 6),
('MED-R7', 'CLN-MED', 'Room 7', 'ROOM', 7), ('MED-R8', 'CLN-MED', 'Room 8', 'ROOM', 8),
('EYE-R1', 'CLN-EYE', 'Room 1', 'ROOM', 1), ('EYE-R2', 'CLN-EYE', 'Room 2', 'ROOM', 2),
('EYE-R3', 'CLN-EYE', 'Room 3', 'ROOM', 3), ('EYE-R4', 'CLN-EYE', 'Room 4', 'ROOM', 4),
('OG-R1', 'CLN-OG', 'Room 1', 'ROOM', 1), ('OG-R2', 'CLN-OG', 'Room 2', 'ROOM', 2),
('OG-R3', 'CLN-OG', 'Room 3', 'ROOM', 3), ('OG-R4', 'CLN-OG', 'Room 4', 'ROOM', 4),
('BIL-C1', 'BIL-01', 'Counter 1', 'COUNTER', 1), ('BIL-C2', 'BIL-01', 'Counter 2', 'COUNTER', 2),
('BIL-C3', 'BIL-01', 'Counter 3', 'COUNTER', 3),
('PHM-C1', 'PHM-OP', 'Counter 1', 'COUNTER', 1), ('PHM-C2', 'PHM-OP', 'Counter 2', 'COUNTER', 2),
('PHM-C3', 'PHM-OP', 'Counter 3', 'COUNTER', 3), ('PHM-C4', 'PHM-OP', 'Counter 4', 'COUNTER', 4);

-- Pharmacy counters serve only READY prescriptions; dispensing starts explicitly, so no implicit serve-start.
UPDATE service_point SET implicit_serve_start = false WHERE station_id = 'PHM-OP';

INSERT INTO priority_category (facility_code, code, prefix, weight, source, min_age) VALUES
('HSI', 'STANDARD', 'A', 1.00, 'DEFAULT',  NULL),
('HSI', 'ELDERLY',  'P', 2.00, 'HIS_AGE',  60),
('HSI', 'OKU',      'P', 2.00, 'HIS_FLAG', NULL),
('HSI', 'PREGNANT', 'P', 2.00, 'COUNTER',  NULL),
('HSI', 'URGENT',   'U', 9.99, 'CLINICAL', NULL);

INSERT INTO sequencing_rule (id, facility_code, type, config, priority, note) VALUES
(gen_random_uuid(), 'HSI', 'DEPENDENCY',    '{"before":"LAB","after":"CLINIC","override_roles":["COUNTER","CLINIC"]}', 10, 'Results must be ready before the doctor'),
(gen_random_uuid(), 'HSI', 'CONDITIONAL',   '{"insert":"BILLING","when":"HIS_ORDER:CHARGE","after":["CLINIC"],"before":["PHARMACY"]}', 20, 'Follows HIS payment status'),
(gen_random_uuid(), 'HSI', 'LAST',          '{"station_type":"PHARMACY","trigger":"HIS_ORDER:PRESCRIPTION","entry_stage":"SCREENING"}', 30, 'Pharmacy is always last; joins the queue from the prescription'),
(gen_random_uuid(), 'HSI', 'LOAD_BALANCE',  '{"among":["LAB","CLINIC"],"metric":"ESTIMATED_WAIT","respect_appointment_time":true,"tie_break":"APPOINTMENT_TIME"}', 40, 'If two stations can go first, choose the lowest estimated wait'),
(gen_random_uuid(), 'HSI', 'VIRTUAL_QUEUE', '{"notify_ahead":"FIVE_LEFT_THRESHOLD","hold_on":"HOLD_ON","hold_off":"HOLD_OFF","max_hold_min":"MAX_HOLD_MIN","stations":["*"]}', 50, 'Notify when 5 left; hold virtual calls at 90% capacity');

-- Development devices. Keys are the dev values from application.yml, stored as sha256 hex (spec/08 §2).
INSERT INTO device (id, facility_code, kind, label, station_ids, service_point_id, api_key_hash) VALUES
('kiosk-1', 'HSI', 'KIOSK', 'Kiosk, main entrance', 'REG-01', NULL, encode(sha256('dev-kiosk-1'::bytea), 'hex')),
('tv-1',    'HSI', 'TV',    'TV, specialist clinics level 2', 'CLN-ORT,CLN-MED,CLN-EYE,CLN-OG', NULL, encode(sha256('dev-tv-1'::bytea), 'hex')),
('tv-2',    'HSI', 'TV',    'TV, outpatient pharmacy', 'PHM-OP', NULL, encode(sha256('dev-tv-2'::bytea), 'hex')),
('door-1',  'HSI', 'DOOR',  'Door, orthopaedic room 3', NULL, 'ORT-R3', encode(sha256('dev-door-1'::bytea), 'hex'));
