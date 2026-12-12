package my.gov.moh.hqs.core.analytics;

import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Patient satisfaction report (API-A13, type {@code satisfaction}; SCR-17 catalogue "Patient satisfaction") from the face
 * rating 1–5 of API-P11. A rating belongs to the visit's service date and to every station where the visit was served
 * (queue entry DONE); the denominator of the response rate is the COMPLETED visits served there that day. Facility-wide
 * figures (totals, per-day trend) count each visit once.
 */
@Service
@Transactional(readOnly = true)
public class SatisfactionReport {

    /** Longest range one request may cover. */
    public static final int MAX_DAYS = 366;

    /**
     * One aggregate: per station and day ({@code rows}), per station over the range ({@code stations}), per day for the
     * facility ({@code days}) or the whole range ({@code totals}); fields that do not apply are null (and omitted in JSON).
     */
    public record Stat(LocalDate date, CapacityAlertService.StationInfo station, long ratings, Double average, List<Long> distribution,
                       long completedVisits, Double responseRate) {
    }

    public record Report(LocalDate from, LocalDate to, Stat totals, List<Stat> stations, List<Stat> days, List<Stat> rows) {
    }

    /** Accumulator: visits, ratings, score sum and the count of each score 1..5. */
    private static final class Acc {
        long visits;
        long ratings;
        long sum;
        final long[] dist = new long[5];

        void add(long visits, long ratings, long sum, long[] dist) {
            this.visits += visits;
            this.ratings += ratings;
            this.sum += sum;
            for (int i = 0; i < 5; i++) {
                this.dist[i] += dist[i];
            }
        }

        Stat stat(LocalDate date, CapacityAlertService.StationInfo station) {
            Double avg = ratings == 0 ? null : round((double) sum / ratings, 2);
            Double rate = visits == 0 ? null : round((double) ratings / visits, 3);
            return new Stat(date, station, ratings, avg, List.of(dist[0], dist[1], dist[2], dist[3], dist[4]), visits, rate);
        }
    }

    private static final String SCORES = """
            count(f.score) as ratings, coalesce(sum(f.score), 0) as score_sum,
            count(*) filter (where f.score = 1) as s1, count(*) filter (where f.score = 2) as s2,
            count(*) filter (where f.score = 3) as s3, count(*) filter (where f.score = 4) as s4,
            count(*) filter (where f.score = 5) as s5
            """;

    private final JdbcTemplate jdbc;
    private final StationService stations;
    private final HqsProperties props;

    public SatisfactionReport(JdbcTemplate jdbc, StationService stations, HqsProperties props) {
        this.jdbc = jdbc;
        this.stations = stations;
        this.props = props;
    }

    public Report report(LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw ApiException.validation("'from' must not be after 'to'");
        }
        if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) {
            throw ApiException.validation("The range may cover at most " + MAX_DAYS + " days");
        }
        Map<String, CapacityAlertService.StationInfo> info = stations.stations().stream()
                .collect(Collectors.toMap(Station::getId, CapacityAlertService.StationInfo::of, (a, b) -> a, LinkedHashMap::new));
        Map<String, Integer> order = new LinkedHashMap<>();
        info.keySet().forEach(id -> order.put(id, order.size()));

        // per station and day: visits served at the station (entry DONE), each visit once per station
        List<Stat> rows = new ArrayList<>();
        Map<String, Acc> perStation = new LinkedHashMap<>();
        jdbc.query("""
                select q.station_id, v.service_date, count(*) as visits,
                """ + SCORES + """
                from visit v
                join (select distinct visit_id, station_id from queue_entry where status = 'DONE') q on q.visit_id = v.id
                left join feedback f on f.visit_id = v.id
                where v.facility_code = ? and v.service_date between ? and ? and v.status = 'COMPLETED'
                group by q.station_id, v.service_date
                """, rs -> {
            String stationId = rs.getString("station_id");
            CapacityAlertService.StationInfo station = info.computeIfAbsent(stationId, id -> new CapacityAlertService.StationInfo(id, id, id, null, null));
            Acc acc = new Acc();
            acc.add(rs.getLong("visits"), rs.getLong("ratings"), rs.getLong("score_sum"), dist(rs));
            rows.add(acc.stat(rs.getDate("service_date").toLocalDate(), station));
            perStation.computeIfAbsent(stationId, id -> new Acc()).add(acc.visits, acc.ratings, acc.sum, acc.dist);
        }, props.getFacility(), Date.valueOf(from), Date.valueOf(to));

        // facility-wide per day: every completed visit once
        Map<LocalDate, Acc> perDay = new TreeMap<>();
        jdbc.query("""
                select v.service_date, count(*) as visits,
                """ + SCORES + """
                from visit v
                left join feedback f on f.visit_id = v.id
                where v.facility_code = ? and v.service_date between ? and ? and v.status = 'COMPLETED'
                group by v.service_date
                """, rs -> {
            Acc acc = new Acc();
            acc.add(rs.getLong("visits"), rs.getLong("ratings"), rs.getLong("score_sum"), dist(rs));
            perDay.put(rs.getDate("service_date").toLocalDate(), acc);
        }, props.getFacility(), Date.valueOf(from), Date.valueOf(to));

        Acc total = new Acc();
        List<Stat> days = new ArrayList<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            Acc acc = perDay.getOrDefault(d, new Acc());
            total.add(acc.visits, acc.ratings, acc.sum, acc.dist);
            days.add(acc.stat(d, null)); // every day of the range, so the trend has no gaps
        }

        Function<String, Integer> rank = id -> order.getOrDefault(id, Integer.MAX_VALUE);
        List<Stat> stationStats = perStation.entrySet().stream()
                .sorted(Comparator.comparing((Map.Entry<String, Acc> e) -> rank.apply(e.getKey())).thenComparing(Map.Entry::getKey))
                .map(e -> e.getValue().stat(null, info.get(e.getKey())))
                .toList();
        rows.sort(Comparator.comparing(Stat::date).thenComparing(s -> rank.apply(s.station().id())));
        return new Report(from, to, total.stat(null, null), stationStats, days, rows);
    }

    /** CSV of the report: one line per station and day, then one facility line ("ALL") per day. */
    public String csv(Report r) {
        StringBuilder out = new StringBuilder("date,station_id,station_name,ratings,average,score_1,score_2,score_3,score_4,score_5,completed_visits,response_rate\r\n");
        for (Stat s : r.rows()) {
            line(out, s, s.station().id(), s.station().nameBm());
        }
        for (Stat s : r.days()) {
            line(out, s, "ALL", "Semua");
        }
        return out.toString();
    }

    private static void line(StringBuilder out, Stat s, String stationId, String stationName) {
        out.append(s.date()).append(',').append(csvField(stationId)).append(',').append(csvField(stationName)).append(',')
                .append(s.ratings()).append(',').append(s.average() == null ? "" : s.average());
        for (Long n : s.distribution()) {
            out.append(',').append(n);
        }
        out.append(',').append(s.completedVisits()).append(',').append(s.responseRate() == null ? "" : s.responseRate()).append("\r\n");
    }

    static String csvField(String v) {
        if (v == null) {
            return "";
        }
        String safe = v;
        // spreadsheet formula injection: a leading = + - @ is neutralised
        if (!safe.isEmpty() && "=+-@".indexOf(safe.charAt(0)) >= 0) {
            safe = "'" + safe;
        }
        return safe.contains(",") || safe.contains("\"") || safe.contains("\n") ? "\"" + safe.replace("\"", "\"\"") + "\"" : safe;
    }

    private static long[] dist(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new long[] {rs.getLong("s1"), rs.getLong("s2"), rs.getLong("s3"), rs.getLong("s4"), rs.getLong("s5")};
    }

    private static double round(double v, int places) {
        return BigDecimal.valueOf(v).setScale(places, RoundingMode.HALF_UP).doubleValue();
    }
}
