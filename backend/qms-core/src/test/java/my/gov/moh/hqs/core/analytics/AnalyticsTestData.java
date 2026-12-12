package my.gov.moh.hqs.core.analytics;

import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Seeds patients, visits, journey steps, queue entries and feedback straight into the tables for the analytics tests. */
final class AnalyticsTestData {

    private final JdbcTemplate jdbc;
    private int ticket = 1;

    AnalyticsTestData(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** A visit of a new patient on {@code serviceDate} with the given status. */
    UUID visit(LocalDate serviceDate, String status) {
        UUID patient = UUID.randomUUID();
        jdbc.update("insert into patient (id, facility_code, mrn) values (?, 'HSI', ?)", patient, "T" + patient.toString().substring(0, 12));
        UUID visit = UUID.randomUUID();
        jdbc.update("insert into visit (id, patient_id, facility_code, service_date, status, opened_at) values (?, ?, 'HSI', ?, ?, ?)",
                visit, patient, Date.valueOf(serviceDate), status, Timestamp.from(Instant.now()));
        return visit;
    }

    /** A journey step and queue entry of the visit at the station. */
    UUID entry(UUID visit, String stationId, String status, Instant joinedAt) {
        UUID step = UUID.randomUUID();
        Integer seq = jdbc.queryForObject("select coalesce(max(seq), 0) + 1 from journey_step where visit_id = ?", Integer.class, visit);
        jdbc.update("insert into journey_step (id, visit_id, station_id, seq, origin, status) values (?, ?, ?, ?, 'STAFF', ?)",
                step, visit, stationId, seq, "DONE".equals(status) ? "DONE" : "ACTIVE");
        UUID entry = UUID.randomUUID();
        String no = String.format("Z%04d", ticket++);
        jdbc.update("""
                insert into queue_entry (id, visit_id, step_id, station_id, ticket_no, series_code, weight, status, joined_at)
                values (?, ?, ?, ?, ?, 'Z', 1.0, ?, ?)
                """, entry, visit, step, stationId, no, status, Timestamp.from(joinedAt));
        return entry;
    }

    void feedback(UUID visit, int score) {
        jdbc.update("insert into feedback (visit_id, score, created_at) values (?, ?, ?)", visit, score, Timestamp.from(Instant.now()));
    }

    void joinedAt(UUID entry, Instant joinedAt) {
        jdbc.update("update queue_entry set joined_at = ? where id = ?", Timestamp.from(joinedAt), entry);
    }

    void status(UUID entry, String status) {
        jdbc.update("update queue_entry set status = ? where id = ?", status, entry);
    }
}
