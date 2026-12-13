package my.gov.moh.hqs.core.queue;

import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Historical wait profile (docs/spec/02 §7.1, V15): aggregates the last {@code PREDICTION_HISTORY_WEEKS} weeks of completed
 * queue entries per station × day of week × hour into {@code station_wait_profile} (median and P80 service time, median
 * and P80 wait, throughput, open service points). Only aggregates are stored. Rebuilt nightly and by API-A26; read by
 * the prediction (cached, refreshed after a rebuild and every {@link #CACHE_TTL}) and by API-A25. Also records
 * {@code qms_prediction_abs_error_minutes} when an entry is first called.
 */
@Service
public class WaitProfileService {

    private static final Logger log = LoggerFactory.getLogger(WaitProfileService.class);
    static final Duration CACHE_TTL = Duration.ofMinutes(10);
    private static final double[] ERROR_BUCKETS = {1, 2, 5, 10, 15, 20, 30, 45, 60, 90, 120};

    public record Summary(LocalDate windowFrom, LocalDate windowTo, int historyWeeks, int stations, int rows, Instant builtAt) {
    }

    public record ProfileRow(String stationId, int dow, int hour, int samples, int days, Double serviceMedianMin, Double serviceP80Min,
                             int waitSamples, Double waitMedianMin, Double waitP80Min, Double throughputPerHour, Double openPoints) {
        WaitPrediction.Bucket bucket() {
            return new WaitPrediction.Bucket(dow, hour, samples, days, serviceMedianMin, serviceP80Min, waitSamples, waitMedianMin, waitP80Min,
                    throughputPerHour, openPoints);
        }
    }

    public record Profile(LocalDate windowFrom, LocalDate windowTo, Instant builtAt, int historyWeeks, List<ProfileRow> rows) {
    }

    private final JdbcTemplate jdbc;
    private final HqsProperties props;
    private final Clock clock;
    private final MeterRegistry meters;
    private final AuditService audit;
    private final TransactionTemplate tx;
    private final Map<String, DistributionSummary> errorSummaries = new ConcurrentHashMap<>();
    private volatile Map<String, Map<Integer, WaitPrediction.Bucket>> cache;
    private volatile Instant cacheLoadedAt = Instant.EPOCH;

    public WaitProfileService(JdbcTemplate jdbc, HqsProperties props, Clock clock, MeterRegistry meters, AuditService audit,
                              PlatformTransactionManager txManager) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(txManager);
        this.props = props;
        this.clock = clock;
        this.meters = meters;
        this.audit = audit;
    }

    // ---- build ------------------------------------------------------------------------------------------------

    private my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks;

    @org.springframework.beans.factory.annotation.Autowired
    void setLocks(my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks) {
        this.locks = locks;
    }

    /** Nightly rebuild (property {@code hqs.queue.prediction-rebuild-cron}, facility time). */
    @Scheduled(cron = "${hqs.queue.prediction-rebuild-cron:0 15 2 * * *}", zone = "${hqs.timezone:Asia/Kuala_Lumpur}")
    public void nightly() {
        try {
            Summary s = tx.execute(status -> locks == null || locks.tryLock("wait-profile-rebuild") ? rebuild(LocalDate.now(clock.withZone(props.zone()))) : null);
            if (s == null) {
                return; // another instance rebuilt it
            }
            log.info("wait profile rebuilt: {} rows for {} stations, {}..{}", s.rows(), s.stations(), s.windowFrom(), s.windowTo());
        } catch (RuntimeException e) {
            log.warn("wait profile rebuild failed: {}", e.getMessage());
        }
    }

    /** API-A26: rebuild now (ADMIN, audited {@code queue.wait_profile.rebuild}). */
    @Transactional
    public Summary rebuildNow(Actor actor) {
        if (actor == null || !actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("Rebuilding the wait profile needs the ADMIN role");
        }
        Summary s = rebuild(LocalDate.now(clock.withZone(props.zone())));
        audit.record(actor, "queue.wait_profile.rebuild", "station_wait_profile", "all", null,
                Map.of("rows", s.rows(), "stations", s.stations(), "window_from", s.windowFrom().toString(), "window_to", s.windowTo().toString()));
        return s;
    }

    /**
     * Replaces every profile row with the aggregates of the {@code PREDICTION_HISTORY_WEEKS} weeks before {@code day}
     * (the build day itself is excluded, it is still running). Service time and throughput go to the hour service
     * started, wait (joined → first CALL) to the hour the patient joined; only entries that ended DONE count.
     */
    @Transactional
    public Summary rebuild(LocalDate day) {
        ZoneId zone = props.zone();
        String tz = zone.getId();
        if (!tz.matches("[A-Za-z0-9_+\\-/]+")) {
            throw new IllegalStateException("Unexpected time zone id " + tz);
        }
        int weeks = Math.max(1, props.getQueue().getPredictionHistoryWeeks());
        LocalDate from = day.minusWeeks(weeks);
        Instant fromAt = from.atStartOfDay(zone).toInstant();
        Instant toAt = day.atStartOfDay(zone).toInstant();
        Instant now = Instant.now(clock);
        jdbc.update("delete from station_wait_profile");
        String sql = """
                insert into station_wait_profile (station_id, dow, hour, samples, days, service_median_min, service_p80_min,
                    wait_samples, wait_median_min, wait_p80_min, throughput_per_hour, open_points, window_from, window_to, built_at)
                with ev as (
                    select ce.entry_id,
                           min(ce.at) filter (where ce.type = 'CALL') as called_at,
                           min(ce.at) filter (where ce.type = 'SERVE_START') as start_at,
                           max(ce.at) filter (where ce.type = 'SERVE_END') as end_at
                    from call_event ce
                    where ce.at >= ? and ce.at < ?
                    group by ce.entry_id
                ), done as (
                    select q.station_id, q.service_point_id, q.joined_at, ev.called_at, ev.start_at, ev.end_at
                    from ev join queue_entry q on q.id = ev.entry_id
                    where q.status = 'DONE'
                ), svc as (
                    select station_id, service_point_id, (start_at at time zone 'TZ') as local_start,
                           extract(epoch from (end_at - start_at)) / 60.0 as minutes
                    from done where start_at is not null and end_at is not null and end_at > start_at
                ), svc_hour as (
                    select station_id, extract(isodow from local_start)::int as dow, extract(hour from local_start)::int as hour,
                           count(*) as samples, count(distinct local_start::date) as days,
                           percentile_cont(0.5) within group (order by minutes) as med,
                           percentile_cont(0.8) within group (order by minutes) as p80
                    from svc group by 1, 2, 3
                ), pts as (
                    select station_id, dow, hour, avg(points) as open_points from (
                        select station_id, extract(isodow from local_start)::int as dow, extract(hour from local_start)::int as hour,
                               local_start::date as d, count(distinct service_point_id) as points
                        from svc where service_point_id is not null group by 1, 2, 3, 4) p
                    group by 1, 2, 3
                ), wt as (
                    select station_id, (joined_at at time zone 'TZ') as local_join, extract(epoch from (called_at - joined_at)) / 60.0 as minutes
                    from done where called_at is not null and called_at >= joined_at
                ), wait_hour as (
                    select station_id, extract(isodow from local_join)::int as dow, extract(hour from local_join)::int as hour,
                           count(*) as n, percentile_cont(0.5) within group (order by minutes) as med,
                           percentile_cont(0.8) within group (order by minutes) as p80
                    from wt group by 1, 2, 3
                ), merged as (
                    select coalesce(s.station_id, w.station_id) as station_id, coalesce(s.dow, w.dow) as dow, coalesce(s.hour, w.hour) as hour,
                           coalesce(s.samples, 0) as samples, coalesce(s.days, 0) as days, s.med as s_med, s.p80 as s_p80,
                           coalesce(w.n, 0) as wait_n, w.med as w_med, w.p80 as w_p80,
                           case when s.days > 0 then s.samples::numeric / s.days end as throughput
                    from svc_hour s
                    full join wait_hour w on w.station_id = s.station_id and w.dow = s.dow and w.hour = s.hour
                )
                select m.station_id, m.dow, m.hour, m.samples, m.days, m.s_med, m.s_p80, m.wait_n, m.w_med, m.w_p80, m.throughput,
                       p.open_points, ?, ?, ?
                from merged m
                left join pts p on p.station_id = m.station_id and p.dow = m.dow and p.hour = m.hour
                where m.station_id in (select id from station)
                """.replace("'TZ'", "'" + tz + "'");
        int rows = jdbc.update(sql, Timestamp.from(fromAt), Timestamp.from(toAt), Date.valueOf(from), Date.valueOf(day), Timestamp.from(now));
        Integer stations = jdbc.queryForObject("select count(distinct station_id) from station_wait_profile", Integer.class);
        invalidate();
        return new Summary(from, day, weeks, stations == null ? 0 : stations, rows, now);
    }

    // ---- read -------------------------------------------------------------------------------------------------

    /** API-A25: the profile rows, optionally for one station and/or one ISO day of week, ordered by station, day and hour. */
    @Transactional(readOnly = true)
    public Profile profile(String stationId, Integer dow) {
        if (dow != null && (dow < 1 || dow > 7)) {
            throw ApiException.validation("dow must be 1 (Monday) .. 7 (Sunday)");
        }
        StringBuilder sql = new StringBuilder("select * from station_wait_profile where 1 = 1");
        List<Object> args = new ArrayList<>();
        if (stationId != null && !stationId.isBlank()) {
            sql.append(" and station_id = ?");
            args.add(stationId.trim());
        }
        if (dow != null) {
            sql.append(" and dow = ?");
            args.add(dow);
        }
        sql.append(" order by station_id, dow, hour");
        LocalDate[] window = new LocalDate[2];
        Instant[] built = new Instant[1];
        List<ProfileRow> rows = jdbc.query(sql.toString(), (rs, i) -> {
            window[0] = rs.getDate("window_from").toLocalDate();
            window[1] = rs.getDate("window_to").toLocalDate();
            built[0] = rs.getTimestamp("built_at").toInstant();
            return row(rs);
        }, args.toArray());
        if (built[0] == null) {
            jdbc.query("select window_from, window_to, built_at from station_wait_profile limit 1", rs -> {
                window[0] = rs.getDate("window_from").toLocalDate();
                window[1] = rs.getDate("window_to").toLocalDate();
                built[0] = rs.getTimestamp("built_at").toInstant();
            });
        }
        return new Profile(window[0], window[1], built[0], props.getQueue().getPredictionHistoryWeeks(), rows);
    }

    /**
     * History for a wait starting at {@code now} that is expected to last about {@code liveMinutes}: the buckets of the
     * current hour and the next hours it reaches (at most {@link WaitPrediction#MAX_HOURS_AHEAD}), pooled; null when the
     * station has no history for them.
     */
    public WaitPrediction.History history(String stationId, ZonedDateTime now, double liveMinutes) {
        Map<Integer, WaitPrediction.Bucket> station = buckets().get(stationId);
        if (station == null || station.isEmpty()) {
            return null;
        }
        int span = WaitPrediction.hoursSpanned(now.getMinute(), liveMinutes);
        List<WaitPrediction.Bucket> used = new ArrayList<>();
        for (int h = 0; h <= span; h++) {
            ZonedDateTime t = now.plusHours(h);
            WaitPrediction.Bucket b = station.get(key(t.getDayOfWeek().getValue(), t.getHour()));
            if (b != null) {
                used.add(b);
            }
        }
        return WaitPrediction.pool(used);
    }

    /** Entries served (DONE with service times) at the station since local midnight. */
    public int todaySamples(String stationId) {
        Instant midnight = LocalDate.now(clock.withZone(props.zone())).atStartOfDay(props.zone()).toInstant();
        Integer n = jdbc.queryForObject("""
                select count(*) from queue_entry
                where station_id = ? and status = 'DONE' and served_start is not null and served_end is not null and served_end >= ?
                """, Integer.class, stationId, Timestamp.from(midnight));
        return n == null ? 0 : n;
    }

    /** Drops the cached profile; the next prediction reloads it. */
    public void invalidate() {
        cacheLoadedAt = Instant.EPOCH;
        cache = null;
    }

    private Map<String, Map<Integer, WaitPrediction.Bucket>> buckets() {
        Map<String, Map<Integer, WaitPrediction.Bucket>> c = cache;
        Instant now = Instant.now(clock);
        if (c != null && Duration.between(cacheLoadedAt, now).compareTo(CACHE_TTL) < 0 && !now.isBefore(cacheLoadedAt)) {
            return c;
        }
        Map<String, Map<Integer, WaitPrediction.Bucket>> loaded = new HashMap<>();
        jdbc.query("select * from station_wait_profile", rs -> {
            ProfileRow r = row(rs);
            loaded.computeIfAbsent(r.stationId(), id -> new HashMap<>()).put(key(r.dow(), r.hour()), r.bucket());
        });
        cache = loaded;
        cacheLoadedAt = now;
        return loaded;
    }

    private static int key(int dow, int hour) {
        return dow * 24 + hour;
    }

    private static ProfileRow row(ResultSet rs) throws SQLException {
        return new ProfileRow(rs.getString("station_id"), rs.getInt("dow"), rs.getInt("hour"), rs.getInt("samples"), rs.getInt("days"),
                dbl(rs, "service_median_min"), dbl(rs, "service_p80_min"), rs.getInt("wait_samples"), dbl(rs, "wait_median_min"),
                dbl(rs, "wait_p80_min"), dbl(rs, "throughput_per_hour"), dbl(rs, "open_points"));
    }

    private static Double dbl(ResultSet rs, String column) throws SQLException {
        BigDecimal v = rs.getBigDecimal(column);
        return v == null ? null : v.doubleValue();
    }

    // ---- accuracy metric --------------------------------------------------------------------------------------

    /**
     * At an entry's first call: |predicted at join − actual wait| into {@code qms_prediction_abs_error_minutes} (tag
     * station). Entries without a stored prediction (joined before V15) and pharmacy entries (prepared, not queued) are skipped.
     */
    public void recordFirstCall(QueueEntry e, Station station, Instant calledAt) {
        if (e.getCallCount() != 1 || e.getPredictedWaitMin() == null || station.getType() == Station.Type.PHARMACY) {
            return;
        }
        double actual = Math.max(0, Duration.between(e.getJoinedAt(), calledAt).toSeconds() / 60.0);
        double error = Math.abs(e.getPredictedWaitMin() - actual);
        errorSummaries.computeIfAbsent(station.getId(), id -> DistributionSummary.builder("qms.prediction.abs.error.minutes")
                        .description("Absolute error of the wait predicted at check-in against the actual wait to the first call (docs/spec/02 §7.1)")
                        .baseUnit("minutes")
                        .tag("station", id)
                        .serviceLevelObjectives(ERROR_BUCKETS)
                        .register(meters))
                .record(error);
    }
}
