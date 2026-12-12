package my.gov.moh.hqs.core.analytics;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.DomainEvent;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Clinic capacity alerts (API-A22, API-S26, EV-17, EV-18). Every {@code hqs.alerts.evaluate-interval} (60 s) it reads,
 * per station, the WAITING count and the longest current wait ({@code now - joined_at} of the oldest WAITING entry).
 * A station with a threshold ({@code wait_alert_minutes}, {@code queue_length_alert}; both off by default) raises an
 * alert when the value reaches the threshold and clears it when the value falls below 80 % of it (hysteresis, so a
 * queue hovering at the threshold does not flap). Raise and clear are outbox events for the staff stream of that
 * station, and Prometheus gauges {@code qms_station_wait_alert{station}}, {@code qms_station_queue_length_alert{station}},
 * {@code qms_station_longest_wait_minutes{station}} plus the counter {@code qms_station_alerts_raised_total{station,kind}}.
 */
@Service
public class CapacityAlertService {

    private static final Logger log = LoggerFactory.getLogger(CapacityAlertService.class);

    /** Clear an alert when the value is below this share of the threshold. */
    public static final double CLEAR_RATIO = 0.8;

    public record StationInfo(String id, String nameBm, String nameEn, String type, String department) {
        static StationInfo of(Station s) {
            return new StationInfo(s.getId(), s.getNameBm(), s.getNameEn(), s.getType().name(), s.getDepartment());
        }
    }

    public record AlertView(Long id, StationInfo station, String kind, int value, int peakValue, int threshold, Instant raisedAt,
                            Instant clearedAt, Integer clearedValue, boolean active) {
    }

    public record ThresholdView(StationInfo station, Integer waitAlertMinutes, Integer queueLengthAlert, int waiting, int longestWaitMin,
                                List<String> activeKinds) {
    }

    /** The current load of one station: WAITING entries and the oldest joined_at among them. */
    record Load(int waiting, int longestWaitMin) {
    }

    /** What one evaluation pass changed (for tests and logs). */
    public record Change(String stationId, CapacityAlert.Kind kind, boolean raised, int value, int threshold) {
    }

    private final CapacityAlert.Repository alerts;
    private final StationService stations;
    private final AdminRepositories.Stations stationRepo;
    private final OutboxPublisher outbox;
    private final AuditService audit;
    private final JdbcTemplate jdbc;
    private final HqsProperties props;
    private final Clock clock;
    private final MeterRegistry meters;
    private final TransactionTemplate tx;
    private final boolean enabled;

    private final Map<String, AtomicInteger> waitAlertGauge = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> queueAlertGauge = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> longestWaitGauge = new ConcurrentHashMap<>();

    public CapacityAlertService(CapacityAlert.Repository alerts, StationService stations, AdminRepositories.Stations stationRepo,
                                OutboxPublisher outbox, AuditService audit, JdbcTemplate jdbc, HqsProperties props, Clock clock,
                                MeterRegistry meters, PlatformTransactionManager txManager,
                                @Value("${hqs.alerts.enabled:true}") boolean enabled) {
        this.alerts = alerts;
        this.stations = stations;
        this.stationRepo = stationRepo;
        this.outbox = outbox;
        this.audit = audit;
        this.jdbc = jdbc;
        this.props = props;
        this.clock = clock;
        this.meters = meters;
        this.enabled = enabled;
        // evaluate() is called by the scheduler, after a threshold change and by tests: one pass at a time, each in its own transaction
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelayString = "${hqs.alerts.evaluate-interval:PT60S}", initialDelayString = "${hqs.alerts.initial-delay:PT60S}")
    public void tick() {
        if (!enabled) {
            return;
        }
        try {
            evaluate();
        } catch (RuntimeException ex) {
            log.warn("capacity alert evaluation failed: {}", ex.getMessage());
        }
    }

    /** One evaluation pass over every station of the facility. */
    public synchronized List<Change> evaluate() {
        List<Change> changes = tx.execute(status -> evaluateInTx());
        return changes == null ? List.of() : changes;
    }

    private List<Change> evaluateInTx() {
        Instant now = Instant.now(clock);
        Map<String, Load> loads = loads(now);
        Map<String, CapacityAlert> active = new HashMap<>();
        for (CapacityAlert a : alerts.active(props.getFacility())) {
            active.put(a.getStationId() + "/" + a.getKind(), a);
        }
        List<Change> changes = new ArrayList<>();
        for (Station s : stations.stations()) {
            Load load = loads.getOrDefault(s.getId(), new Load(0, 0));
            gauge(longestWaitGauge, "qms.station.longest.wait.minutes", s.getId()).set(load.longestWaitMin());
            check(s, CapacityAlert.Kind.WAIT, s.getWaitAlertMinutes(), load.longestWaitMin(), active.get(s.getId() + "/WAIT"), now, changes);
            check(s, CapacityAlert.Kind.QUEUE_LENGTH, s.getQueueLengthAlert(), load.waiting(), active.get(s.getId() + "/QUEUE_LENGTH"), now, changes);
            gauge(waitAlertGauge, "qms.station.wait.alert", s.getId()).set(isActive(s.getId(), CapacityAlert.Kind.WAIT, active, changes) ? 1 : 0);
            gauge(queueAlertGauge, "qms.station.queue.length.alert", s.getId()).set(isActive(s.getId(), CapacityAlert.Kind.QUEUE_LENGTH, active, changes) ? 1 : 0);
        }
        return changes;
    }

    private static boolean isActive(String stationId, CapacityAlert.Kind kind, Map<String, CapacityAlert> before, List<Change> changes) {
        for (Change c : changes) {
            if (c.stationId().equals(stationId) && c.kind() == kind) {
                return c.raised();
            }
        }
        return before.containsKey(stationId + "/" + kind);
    }

    private void check(Station s, CapacityAlert.Kind kind, Integer threshold, int value, CapacityAlert current, Instant now, List<Change> changes) {
        if (current == null) {
            if (threshold != null && value >= threshold) {
                CapacityAlert a = alerts.save(new CapacityAlert(props.getFacility(), s.getId(), kind, value, threshold, now));
                publish(EventTypes.STATION_ALERT_RAISED, s, a, value, now);
                Counter.builder("qms.station.alerts.raised").description("Capacity alerts raised (API-A22)")
                        .tag("station", s.getId()).tag("kind", kind.name()).register(meters).increment();
                changes.add(new Change(s.getId(), kind, true, value, threshold));
                log.info("capacity alert raised: station {} {} {} >= {}", s.getId(), kind, value, threshold);
            }
            return;
        }
        // threshold switched off, or the value fell below 80 % of the threshold now in force
        if (threshold == null || value < threshold * CLEAR_RATIO) {
            current.clear(value, now);
            alerts.save(current);
            publish(EventTypes.STATION_ALERT_CLEARED, s, current, value, now);
            changes.add(new Change(s.getId(), kind, false, value, current.getThreshold()));
            log.info("capacity alert cleared: station {} {} {} (threshold {})", s.getId(), kind, value, current.getThreshold());
        } else {
            current.observe(value);
            alerts.save(current);
        }
    }

    private void publish(String type, Station s, CapacityAlert a, int value, Instant now) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("alert_id", a.getId());
        payload.put("station_id", s.getId());
        payload.put("station_name", Map.of("ms", s.getNameBm(), "en", s.getNameEn()));
        payload.put("kind", a.getKind().name());
        payload.put("value", value);
        payload.put("threshold", a.getThreshold());
        payload.put("active", a.isActive());
        payload.put("raised_at", a.getRaisedAt().toString());
        if (a.getClearedAt() != null) {
            payload.put("cleared_at", a.getClearedAt().toString());
        }
        payload.put("at", now.toString());
        outbox.publish(DomainEvent.of(type, "station_alert", String.valueOf(a.getId()), payload).at(s.getId(), null, null));
    }

    private AtomicInteger gauge(Map<String, AtomicInteger> holder, String name, String stationId) {
        return holder.computeIfAbsent(stationId, id -> {
            AtomicInteger v = new AtomicInteger();
            Gauge.builder(name, v, AtomicInteger::get).tag("station", id).register(meters);
            return v;
        });
    }

    /** WAITING count and longest wait per station of the facility. */
    Map<String, Load> loads(Instant now) {
        Map<String, Load> out = new HashMap<>();
        jdbc.query("""
                select q.station_id, count(*) as waiting, min(q.joined_at) as oldest
                from queue_entry q join station s on s.id = q.station_id
                where s.facility_code = ? and q.status = 'WAITING'
                group by q.station_id
                """, rs -> {
            Timestamp oldest = rs.getTimestamp("oldest");
            long minutes = oldest == null ? 0 : Math.max(0, Duration.between(oldest.toInstant(), now).toMinutes());
            out.put(rs.getString("station_id"), new Load(rs.getInt("waiting"), (int) Math.min(Integer.MAX_VALUE, minutes)));
        }, props.getFacility());
        return out;
    }

    // ---- reads and settings ------------------------------------------------------------------------------

    public List<AlertView> active() {
        return tx.execute(status -> alerts.active(props.getFacility()).stream().map(this::view).toList());
    }

    public List<AlertView> activeAt(String stationId) {
        return tx.execute(status -> alerts.activeAt(stationId).stream().map(this::view).toList());
    }

    public List<AlertView> history(Instant from, Instant to) {
        return tx.execute(status -> alerts.history(props.getFacility(), from, to).stream().map(this::view).toList());
    }

    public List<ThresholdView> thresholds() {
        return tx.execute(status -> {
            Map<String, Load> loads = loads(Instant.now(clock));
            Map<String, List<String>> activeKinds = new HashMap<>();
            for (CapacityAlert a : alerts.active(props.getFacility())) {
                activeKinds.computeIfAbsent(a.getStationId(), k -> new ArrayList<>()).add(a.getKind().name());
            }
            return stations.stations().stream().map(s -> {
                Load l = loads.getOrDefault(s.getId(), new Load(0, 0));
                return new ThresholdView(StationInfo.of(s), s.getWaitAlertMinutes(), s.getQueueLengthAlert(), l.waiting(), l.longestWaitMin(),
                        activeKinds.getOrDefault(s.getId(), List.of()));
            }).toList();
        });
    }

    /** API-A22 (PUT): set or switch off a station's thresholds (ADMIN, audited); the next pass runs at once. */
    public ThresholdView setThresholds(String stationId, Integer waitAlertMinutes, Integer queueLengthAlert, Actor actor) {
        if (actor == null || !actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("Changing the configuration needs the ADMIN role");
        }
        if (waitAlertMinutes != null && (waitAlertMinutes < 0 || waitAlertMinutes > 1440)) {
            throw ApiException.validation("wait_alert_minutes must be between 1 and 1440 (0 or null = off)");
        }
        if (queueLengthAlert != null && (queueLengthAlert < 0 || queueLengthAlert > 10000)) {
            throw ApiException.validation("queue_length_alert must be between 1 and 10000 (0 or null = off)");
        }
        tx.executeWithoutResult(status -> {
            Station s = stations.station(stationId);
            Map<String, Object> before = new LinkedHashMap<>();
            before.put("wait_alert_minutes", s.getWaitAlertMinutes());
            before.put("queue_length_alert", s.getQueueLengthAlert());
            s.setCapacityAlert(waitAlertMinutes, queueLengthAlert);
            stationRepo.save(s);
            Map<String, Object> after = new LinkedHashMap<>();
            after.put("wait_alert_minutes", s.getWaitAlertMinutes());
            after.put("queue_length_alert", s.getQueueLengthAlert());
            audit.record(actor, "config.station.capacity_alert", "station", stationId, before, after);
        });
        evaluate();
        return thresholds().stream().filter(t -> t.station().id().equals(stationId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("station " + stationId));
    }

    private AlertView view(CapacityAlert a) {
        StationInfo station = stationRepo.findById(a.getStationId()).map(StationInfo::of)
                .orElse(new StationInfo(a.getStationId(), a.getStationId(), a.getStationId(), null, null));
        return new AlertView(a.getId(), station, a.getKind().name(), a.getValue(), a.getPeakValue(), a.getThreshold(), a.getRaisedAt(),
                a.getClearedAt(), a.getClearedValue(), a.isActive());
    }
}
