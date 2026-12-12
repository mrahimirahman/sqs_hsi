package my.gov.moh.hqs.core.queue;

import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import my.gov.moh.hqs.core.TestcontainersConfig;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Wait-time prediction from history (docs/spec/02 §7.1, V15): the profile build from call_event history across days and
 * hours, the blended estimate (history alone, then blended with today's service times), paused rooms not counted
 * (REQ-44), the tracker and call-panel fields and the accuracy metric. Uses its own station CLN-WTP, removed afterwards.
 */
@SpringBootTest
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class WaitPredictionIT {

    private static final String ST = "CLN-WTP";
    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final Actor ADMIN = new Actor(Actor.Type.STAFF, "svc", "admin1", null, List.of("ADMIN"), List.of(), "t");
    private static final Actor MANAGER = new Actor(Actor.Type.STAFF, "svc", "mgr1", null, List.of("MANAGEMENT"), List.of(), "t");
    private static final int[] WAITS = {20, 20, 30, 40, 40};
    private static final int[] SERVICE = {6, 6, 8, 10, 10};

    @Autowired JdbcTemplate jdbc;
    @Autowired WaitProfileService profiles;
    @Autowired QueueQueries queries;
    @Autowired StationService stations;
    @Autowired MeterRegistry meters;

    private ZonedDateTime now;
    private int ticket = 1;
    private UUID lastWaitingVisit;

    @BeforeAll
    void seed() {
        now = ZonedDateTime.now(KL);
        jdbc.update("""
                insert into station (id, facility_code, his_code, type, name_en, name_bm, department, opens_at, closes_at, waiting_capacity,
                                     status, default_service_min, sort_order)
                values (?, 'HSI', 'WTP-OPD', 'CLINIC', 'Prediction test clinic', 'Klinik ujian ramalan', 'Test', '00:00', '23:59', 50, 'OPEN', 5, 99)
                """, ST);
        jdbc.update("insert into service_point (id, station_id, label, kind, status, sort_order) values ('WTP-R1', ?, 'Bilik 1', 'ROOM', 'OPEN', 1)", ST);
        jdbc.update("insert into service_point (id, station_id, label, kind, status, sort_order) values ('WTP-R2', ?, 'Bilik 2', 'ROOM', 'OPEN', 2)", ST);
        jdbc.update("insert into service_point (id, station_id, label, kind, status, sort_order) values ('WTP-R3', ?, 'Bilik 3', 'ROOM', 'CLOSED', 3)", ST);

        // history: the current hour and the next three, on the same weekday 1..4 weeks back; 5 served entries per hour
        for (int h = 0; h <= 3; h++) {
            ZonedDateTime hour = now.plusHours(h).truncatedTo(ChronoUnit.HOURS);
            for (int w = 1; w <= 4; w++) {
                ZonedDateTime base = hour.minusWeeks(w);
                for (int i = 0; i < 5; i++) {
                    history(base.plusMinutes(i), WAITS[i], base.plusMinutes(45 + i), SERVICE[i], i % 2 == 0 ? "WTP-R1" : "WTP-R2", "DONE");
                }
            }
        }
        ZonedDateTime hour0 = now.truncatedTo(ChronoUnit.HOURS);
        // outside the window (9 weeks back), not completed (NO_SHOW) and today's: none of them may count
        history(hour0.minusWeeks(9).plusMinutes(1), 90, hour0.minusWeeks(9).plusMinutes(50), 55, "WTP-R1", "DONE");
        history(hour0.minusWeeks(1).plusMinutes(2), 90, hour0.minusWeeks(1).plusMinutes(50), 55, "WTP-R1", "NO_SHOW");
        if (now.getMinute() >= 2) {
            history(hour0.plusMinutes(0), 1, hour0.plusMinutes(1), 1, "WTP-R1", "DONE");
        }
    }

    @AfterAll
    void cleanUp() {
        jdbc.update("delete from station_wait_profile where station_id = ?", ST);
        jdbc.update("delete from call_event where station_id = ?", ST);
        jdbc.update("update service_point set current_entry_id = null where station_id = ?", ST);
        jdbc.update("delete from queue_entry where station_id = ?", ST);
        jdbc.update("delete from journey_step where station_id = ?", ST);
        jdbc.update("delete from service_point where station_id = ?", ST);
        jdbc.update("delete from station where id = ?", ST);
        profiles.invalidate();
    }

    @Test
    @Order(1)
    void rebuildAggregatesTheWindowPerStationWeekdayAndHour() {
        assertThatThrownBy(() -> profiles.rebuildNow(MANAGER)).isInstanceOf(ApiException.class);
        WaitProfileService.Summary s = profiles.rebuildNow(ADMIN);
        LocalDate today = now.toLocalDate();
        assertThat(s.windowTo()).isEqualTo(today);
        assertThat(s.windowFrom()).isEqualTo(today.minusWeeks(8)); // PREDICTION_HISTORY_WEEKS
        assertThat(s.historyWeeks()).isEqualTo(8);
        assertThat(s.rows()).isGreaterThanOrEqualTo(4);

        int dow = now.getDayOfWeek().getValue();
        WaitProfileService.Profile p = profiles.profile(ST, dow);
        WaitProfileService.ProfileRow row = p.rows().stream().filter(r -> r.hour() == now.getHour()).findFirst().orElseThrow();
        assertThat(row.stationId()).isEqualTo(ST);
        assertThat(row.samples()).isEqualTo(20);
        assertThat(row.days()).isEqualTo(4);
        assertThat(row.serviceMedianMin()).isEqualTo(8.0);
        assertThat(row.serviceP80Min()).isEqualTo(10.0);
        assertThat(row.waitSamples()).isEqualTo(20);
        assertThat(row.waitMedianMin()).isEqualTo(30.0);
        assertThat(row.throughputPerHour()).isEqualTo(5.0);
        assertThat(row.openPoints()).isEqualTo(2.0);
        assertThat(p.builtAt()).isNotNull();

        // aggregates only: no entry, visit or patient columns in the table
        List<String> columns = jdbc.queryForList("select column_name from information_schema.columns where table_name = 'station_wait_profile'", String.class);
        assertThat(columns).noneMatch(c -> c.contains("visit") || c.contains("patient") || c.contains("entry") || c.contains("mrn"));

        assertThatThrownBy(() -> profiles.profile(ST, 8)).isInstanceOf(ApiException.class);
    }

    @Test
    @Order(2)
    void historyAloneThenPausedRoomsDoNotCount() {
        Station station = stations.station(ST);
        // nothing served today: history only; 4 ahead × 8 min ÷ 2 open rooms (Bilik 3 is CLOSED) = 16 → 15, P80 4 × 10 ÷ 2 = 20
        WaitPrediction.Result r = queries.estimate(station, 4, null);
        assertThat(r.source()).isEqualTo("history");
        assertThat(r.estimateMin()).isEqualTo(15);
        assertThat(r.low()).isEqualTo(15);
        assertThat(r.high()).isEqualTo(20);
        assertThat(r.confidence()).isEqualTo("medium");
        assertThat(queries.activePoints(ST, null)).isEqualTo(2);

        // Bilik 2 on break (REQ-44): one room left
        jdbc.update("update service_point set paused_at = ?, paused_by = 'drx', pause_reason = 'Rehat' where id = 'WTP-R2'", Timestamp.from(Instant.now()));
        assertThat(queries.activePoints(ST, null)).isEqualTo(1);
        WaitPrediction.Result paused = queries.estimate(station, 4, null);
        assertThat(paused.estimateMin()).isEqualTo(30);
        assertThat(paused.high()).isEqualTo(40);
        assertThat(queries.estimateMinutes(station, 4)).isEqualTo(30);
    }

    @Test
    @Order(3)
    void todaysServiceTimesBlendInAndShowOnTrackerAndCallPanel() {
        Station station = stations.station(ST);
        // five patients served today at 20 min each: live EWMA 20, weight 5 / (5 + PREDICTION_MIN_SAMPLES) = 0.5
        Instant t = Instant.now();
        for (int i = 0; i < 5; i++) {
            UUID visit = visit();
            UUID e = entry(visit, "DONE", t.minusSeconds(3600));
            jdbc.update("update queue_entry set served_start = ?, served_end = ? where id = ?",
                    Timestamp.from(t.minusSeconds(1200 + i)), Timestamp.from(t.minusSeconds(i)), e);
        }
        assertThat(profiles.todaySamples(ST)).isEqualTo(5);
        WaitPrediction.Result r = queries.estimate(station, 4, null);
        assertThat(r.source()).isEqualTo("blend");
        assertThat(r.liveWeight()).isEqualTo(0.5);
        // 4 × (0.5 × 20 + 0.5 × 8) ÷ 1 = 56 → 55; P80 4 × (0.5 × 26 + 0.5 × 10) = 72 → 75
        assertThat(r.estimateMin()).isEqualTo(55);
        assertThat(r.high()).isEqualTo(75);
        assertThat(r.confidence()).isEqualTo("high");

        // three waiting patients: the call panel shows the expected wait of the last one, the tracker a range
        for (int i = 0; i < 3; i++) {
            lastWaitingVisit = visit();
            entry(lastWaitingVisit, "WAITING", t.minusSeconds(600 - i * 60L));
        }
        QueueViews.StationQueue q = queries.stationQueue(ST, "ms");
        QueueViews.ExpectedWait expected = (QueueViews.ExpectedWait) q.station().get("expected_wait");
        assertThat(expected.ahead()).isEqualTo(2);
        assertThat(expected.activePoints()).isEqualTo(1);
        assertThat(expected.source()).isEqualTo("blend");
        assertThat(expected.estimateMin()).isEqualTo(queries.estimate(station, 2, null).estimateMin());
        assertThat(expected.range().high()).isGreaterThan(expected.range().low());

        QueueViews.Position pos = queries.positionOf(lastWaitingVisit).orElseThrow();
        assertThat(pos.ahead()).isEqualTo(2);
        assertThat(pos.estimateMin()).isEqualTo(30); // 2 × 14 = 28 → 30
        assertThat(pos.estimateRange().low()).isEqualTo(30);
        assertThat(pos.estimateRange().high()).isEqualTo(40); // 2 × 18 = 36 → 40
        assertThat(pos.estimateSource()).isEqualTo("blend");
        assertThat(pos.estimateConfidence()).isEqualTo("high");

        // a patient joining now (not eligible yet in this sketch) would have all three ahead
        QueueEntry joining = new QueueEntry(visit(), UUID.randomUUID(), ST, "Z9999", "Z", "STANDARD", BigDecimal.ONE, QueueEntry.Presence.PHYSICAL, null, t);
        assertThat(queries.predictAtJoin(joining, station)).isEqualTo(queries.estimate(station, 3, null).estimateMin());
    }

    @Test
    @Order(4)
    void firstCallRecordsTheAbsoluteErrorOfThePredictionMadeAtJoin() {
        Station station = stations.station(ST);
        Instant joined = Instant.now().minusSeconds(40 * 60);
        QueueEntry e = new QueueEntry(UUID.randomUUID(), UUID.randomUUID(), ST, "Z9998", "Z", "STANDARD", BigDecimal.ONE, QueueEntry.Presence.PHYSICAL, null, joined);
        e.setPredictedWaitMin(25);
        Instant calledAt = joined.plusSeconds(40 * 60);
        e.call("WTP-R1", calledAt);
        queries.recordFirstCall(e, station, calledAt);
        e.call("WTP-R1", calledAt.plusSeconds(60)); // a recall is not a new sample
        queries.recordFirstCall(e, station, calledAt.plusSeconds(60));

        DistributionSummary summary = meters.find("qms.prediction.abs.error.minutes").tag("station", ST).summary();
        assertThat(summary).isNotNull();
        assertThat(summary.count()).isEqualTo(1);
        assertThat(summary.totalAmount()).isEqualTo(15.0); // |25 − 40|
    }

    @Test
    @Order(5)
    void profileReadsEveryStationWhenNoFilterIsGiven() {
        WaitProfileService.Profile all = profiles.profile(null, null);
        assertThat(all.rows()).extracting(WaitProfileService.ProfileRow::stationId).contains(ST);
        assertThat(all.windowFrom()).isNotNull();
        assertThat(all.rows()).allSatisfy(r -> assertThat(r.dow()).isBetween(1, 7));
    }

    // ---- seeding ----------------------------------------------------------------------------------------------

    /** A finished (or not) entry with CALL, SERVE_START and SERVE_END events, the way the call panel records them. */
    private void history(ZonedDateTime joined, int waitMin, ZonedDateTime start, int serviceMin, String servicePoint, String status) {
        UUID visit = visit(joined.toLocalDate());
        UUID e = entry(visit, status, joined.toInstant());
        jdbc.update("update queue_entry set service_point_id = ? where id = ?", servicePoint, e);
        event(e, visit, "CALL", joined.plusMinutes(waitMin).toInstant(), servicePoint);
        if ("DONE".equals(status)) {
            event(e, visit, "SERVE_START", start.toInstant(), servicePoint);
            event(e, visit, "SERVE_END", start.plusMinutes(serviceMin).toInstant(), servicePoint);
        }
    }

    private void event(UUID entry, UUID visit, String type, Instant at, String servicePoint) {
        jdbc.update("insert into call_event (entry_id, visit_id, station_id, type, staff_id, service_point_id, at) values (?, ?, ?, ?, 'drx', ?, ?)",
                entry, visit, ST, type, servicePoint, Timestamp.from(at));
    }

    private UUID visit() {
        return visit(LocalDate.now(KL));
    }

    private UUID visit(LocalDate serviceDate) {
        UUID patient = UUID.randomUUID();
        jdbc.update("insert into patient (id, facility_code, mrn) values (?, 'HSI', ?)", patient, "W" + patient.toString().substring(0, 12));
        UUID visit = UUID.randomUUID();
        jdbc.update("insert into visit (id, patient_id, facility_code, service_date, status, opened_at) values (?, ?, 'HSI', ?, 'IN_PROGRESS', ?)",
                visit, patient, Date.valueOf(serviceDate), Timestamp.from(Instant.now()));
        return visit;
    }

    private UUID entry(UUID visit, String status, Instant joinedAt) {
        UUID step = UUID.randomUUID();
        jdbc.update("insert into journey_step (id, visit_id, station_id, seq, origin, status) values (?, ?, ?, 1, 'STAFF', ?)",
                step, visit, ST, "WAITING".equals(status) ? "ACTIVE" : "DONE");
        UUID entry = UUID.randomUUID();
        jdbc.update("""
                insert into queue_entry (id, visit_id, step_id, station_id, ticket_no, series_code, weight, status, joined_at)
                values (?, ?, ?, ?, ?, 'Z', 1.0, ?, ?)
                """, entry, visit, step, ST, String.format("W%04d", ticket++), status, Timestamp.from(joinedAt));
        return entry;
    }
}
