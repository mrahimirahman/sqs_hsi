-- A TV for the main registration hall: shows calls of REG-01 with their series and counters (REQ-38).
INSERT INTO device (id, facility_code, kind, label, station_ids, service_point_id, api_key_hash, location_code) VALUES
('tv-3', 'HSI', 'TV', 'TV, main registration hall', 'REG-01', NULL, encode(sha256('dev-tv-3'::bytea), 'hex'), 'REG-MAIN');
