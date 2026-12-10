-- Arrival at a station (REQ-43; HOD IT direction of 10 Dec 2026, point 6): the patient scans the ticket QR at the
-- clinic counter's scanner, so the clinic knows who is actually in the waiting area.
ALTER TABLE queue_entry ADD COLUMN arrived_at timestamptz;                        -- first seen at this station: counter scan, or implied by serving
ALTER TABLE station     ADD COLUMN arrival_required boolean NOT NULL DEFAULT false; -- when true, call-next sees only patients whose arrival is recorded

-- Patients already queued at a registration counter today checked in standing there.
UPDATE queue_entry e SET arrived_at = e.joined_at
FROM station s WHERE s.id = e.station_id AND s.type = 'REGISTRATION' AND e.arrived_at IS NULL;
