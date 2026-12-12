package my.gov.moh.hqs.core.analytics;

import io.micrometer.core.instrument.MeterRegistry;
import my.gov.moh.hqs.core.TestcontainersConfig;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Capacity alerts (API-A22, API-S26, EV-17, EV-18): raise at the threshold, stay raised above 80 % of it, clear below,
 * with outbox events for the station's staff stream and the Prometheus gauges. The evaluator is called directly; the
 * 60 s schedule only calls the same method (one pass at a time, so a scheduled pass in between changes nothing here).
 */
@SpringBootTest
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class CapacityAlertIT {

    private static final String STATION = "CLN-EYE";
    /** A past service date: today's end-of-day sweep never touches these visits. */
    private static final LocalDate DAY = LocalDate.of(2025, 1, 2);
    private static final Actor ADMIN = new Actor(Actor.Type.STAFF, "svc", "admin1", null, List.of("ADMIN"), List.of(), "t");
    private static final Actor MANAGER = new Actor(Actor.Type.STAFF, "svc", "mgr1", null, List.of("MANAGEMENT"), List.of(), "t");

    @Autowired CapacityAlertService alerts;
    @Autowired JdbcTemplate jdbc;
    @Autowired MeterRegistry meters;

    @AfterEach
    void tidy() {
        alerts.setThresholds(STATION, null, null, ADMIN);
        jdbc.update("update queue_entry set status = 'CANCELLED' where station_id = ? and status = 'WAITING'", STATION);
        alerts.evaluate();
    }

    @Test
    void waitAlertRaisesAtTheThresholdAndClearsBelowEightyPercent() {
        AnalyticsTestData data = new AnalyticsTestData(jdbc);
        Instant now = Instant.now();
        UUID entry = data.entry(data.visit(DAY, "CHECKED_IN"), STATION, "WAITING", now.minus(30, ChronoUnit.MINUTES));
        long seqBefore = latestSeq();

        // off by default: a 30-minute wait raises nothing
        alerts.evaluate();
        assertThat(alerts.activeAt(STATION)).isEmpty();

        CapacityAlertService.ThresholdView set = alerts.setThresholds(STATION, 45, null, ADMIN);
        assertThat(set.waitAlertMinutes()).isEqualTo(45);
        assertThat(set.queueLengthAlert()).isNull();
        assertThat(set.waiting()).isEqualTo(1);
        assertThat(alerts.activeAt(STATION)).as("30 min < 45 min").isEmpty();

        data.joinedAt(entry, now.minus(50, ChronoUnit.MINUTES));
        alerts.evaluate();
        List<CapacityAlertService.AlertView> active = alerts.activeAt(STATION);
        assertThat(active).hasSize(1);
        CapacityAlertService.AlertView raised = active.get(0);
        assertThat(raised.kind()).isEqualTo("WAIT");
        assertThat(raised.threshold()).isEqualTo(45);
        assertThat(raised.value()).isBetween(50, 51);
        assertThat(raised.station().nameBm()).isEqualTo("Klinik Mata");
        assertThat(raised.active()).isTrue();
        assertThat(gauge("qms.station.wait.alert")).isEqualTo(1.0);
        assertThat(gauge("qms.station.longest.wait.minutes")).isGreaterThanOrEqualTo(50.0);
        assertThat(meters.get("qms.station.alerts.raised").tag("station", STATION).tag("kind", "WAIT").counter().count()).isGreaterThanOrEqualTo(1.0);

        Map<String, Object> event = lastEvent("station.alert_raised", seqBefore);
        assertThat(event.get("station_id")).isEqualTo(STATION);
        assertThat(String.valueOf(event.get("payload"))).contains("\"kind\": \"WAIT\"").contains("\"threshold\": 45");

        // a second pass raises no second alert
        alerts.evaluate();
        assertThat(alerts.activeAt(STATION)).hasSize(1);

        // hysteresis: 40 min is under the threshold but not under 80 % of it (36 min), so the alert stays
        data.joinedAt(entry, now.minus(40, ChronoUnit.MINUTES));
        alerts.evaluate();
        assertThat(alerts.activeAt(STATION)).hasSize(1);

        // 30 min < 36 min: cleared
        data.joinedAt(entry, now.minus(30, ChronoUnit.MINUTES));
        long seqBeforeClear = latestSeq();
        alerts.evaluate();
        assertThat(alerts.activeAt(STATION)).isEmpty();
        assertThat(gauge("qms.station.wait.alert")).isEqualTo(0.0);
        assertThat(lastEvent("station.alert_cleared", seqBeforeClear).get("station_id")).isEqualTo(STATION);

        List<CapacityAlertService.AlertView> history = alerts.history(now.minus(1, ChronoUnit.HOURS), Instant.now().plusSeconds(60));
        assertThat(history).filteredOn(a -> a.station().id().equals(STATION) && a.id().equals(raised.id())).singleElement().satisfies(a -> {
            assertThat(a.active()).isFalse();
            assertThat(a.clearedAt()).isNotNull();
            assertThat(a.peakValue()).isGreaterThanOrEqualTo(50);
            assertThat(a.clearedValue()).isBetween(30, 31);
        });
    }

    @Test
    void queueLengthAlertAndSwitchingTheThresholdOffClearsIt() {
        AnalyticsTestData data = new AnalyticsTestData(jdbc);
        Instant now = Instant.now();
        data.entry(data.visit(DAY, "CHECKED_IN"), STATION, "WAITING", now.minus(5, ChronoUnit.MINUTES));
        data.entry(data.visit(DAY, "CHECKED_IN"), STATION, "WAITING", now.minus(2, ChronoUnit.MINUTES));

        alerts.setThresholds(STATION, null, 2, ADMIN); // evaluates at once
        assertThat(alerts.activeAt(STATION)).singleElement().satisfies(a -> {
            assertThat(a.kind()).isEqualTo("QUEUE_LENGTH");
            assertThat(a.value()).isEqualTo(2);
        });
        assertThat(alerts.active()).anyMatch(a -> a.station().id().equals(STATION));
        assertThat(alerts.thresholds()).filteredOn(t -> t.station().id().equals(STATION)).singleElement()
                .satisfies(t -> assertThat(t.activeKinds()).containsExactly("QUEUE_LENGTH"));
        assertThat(gauge("qms.station.queue.length.alert")).isEqualTo(1.0);

        alerts.setThresholds(STATION, 0, 0, ADMIN); // 0 = off
        assertThat(alerts.activeAt(STATION)).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'config.station.capacity_alert' and target_id = ?", Long.class, STATION))
                .isGreaterThanOrEqualTo(2);
    }

    @Test
    void onlyAdminChangesThresholdsAndValuesAreChecked() {
        assertThatThrownBy(() -> alerts.setThresholds(STATION, 45, null, MANAGER)).isInstanceOf(ApiException.class)
                .extracting("status").hasToString("403 FORBIDDEN");
        assertThatThrownBy(() -> alerts.setThresholds(STATION, -1, null, ADMIN)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> alerts.setThresholds("NOPE", 45, null, ADMIN)).isInstanceOf(ApiException.class);
    }

    private double gauge(String name) {
        return meters.get(name).tag("station", STATION).gauge().value();
    }

    private long latestSeq() {
        return jdbc.queryForObject("select coalesce(max(seq), 0) from outbox_event", Long.class);
    }

    private Map<String, Object> lastEvent(String type, long afterSeq) {
        return jdbc.queryForMap("select station_id, payload::text as payload from outbox_event where event_type = ? and seq > ? order by seq desc limit 1",
                type, afterSeq);
    }
}
