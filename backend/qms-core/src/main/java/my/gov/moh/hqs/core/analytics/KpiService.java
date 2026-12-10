package my.gov.moh.hqs.core.analytics;

import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.queue.CallEvent;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueRepositories;
import my.gov.moh.hqs.core.queue.QueueViews;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** KPI summary tiles (API-A10). Computed from CallEvent and Visit rows of one day; materialised snapshots come later (E13.3). */
@Service
@Transactional(readOnly = true)
public class KpiService {

    public record StationKpi(QueueViews.StationRef station, int waiting, Integer medianMin, Integer p90Min, String status) {
    }

    public record Summary(LocalDate date, long checkedIn, long inHospital, long done, Double noShowRate, Integer doorToDoctorMedianMin,
                          Integer pharmacyTatMedianMin, Double satisfaction, Map<String, Double> notifications, List<StationKpi> stations) {
    }

    private final VisitRepositories.Visits visits;
    private final QueueRepositories.CallEvents callEvents;
    private final QueueRepositories.Entries entries;
    private final StationService stations;
    private final QueueQueries queries;
    private final HqsProperties props;
    private final Clock clock;

    public KpiService(VisitRepositories.Visits visits, QueueRepositories.CallEvents callEvents, QueueRepositories.Entries entries,
                      StationService stations, QueueQueries queries, HqsProperties props, Clock clock) {
        this.visits = visits;
        this.callEvents = callEvents;
        this.entries = entries;
        this.stations = stations;
        this.queries = queries;
        this.props = props;
        this.clock = clock;
    }

    public Summary summary(LocalDate date) {
        Instant from = date.atStartOfDay(props.zone()).toInstant();
        Instant to = date.plusDays(1).atStartOfDay(props.zone()).toInstant();
        String f = props.getFacility();
        long checkedIn = visits.countByFacilityCodeAndServiceDateAndStatusIn(f, date, List.of(Visit.Status.CHECKED_IN, Visit.Status.IN_PROGRESS, Visit.Status.COMPLETED, Visit.Status.ABANDONED));
        long inHospital = visits.countByFacilityCodeAndServiceDateAndStatusIn(f, date, List.of(Visit.Status.CHECKED_IN, Visit.Status.IN_PROGRESS));
        long done = visits.countByFacilityCodeAndServiceDateAndStatusIn(f, date, List.of(Visit.Status.COMPLETED));

        List<Long> doorToDoctor = new ArrayList<>();
        List<Long> pharmacyTat = new ArrayList<>();
        List<StationKpi> stationKpis = new ArrayList<>();
        Map<UUID, Instant> firstClinicServe = new HashMap<>();
        for (Station s : stations.stations()) {
            List<CallEvent> events = callEvents.findByStationIdAndAtBetween(s.getId(), from, to);
            Map<UUID, Instant> firstCall = new HashMap<>();
            for (CallEvent e : events) {
                if (e.getType() == CallEvent.Type.CALL) {
                    firstCall.putIfAbsent(e.getEntryId(), e.getAt());
                }
                if (e.getType() == CallEvent.Type.SERVE_START && s.getType() == Station.Type.CLINIC) {
                    firstClinicServe.merge(e.getVisitId(), e.getAt(), (a, b) -> a.isBefore(b) ? a : b);
                }
            }
            List<Long> waits = new ArrayList<>();
            firstCall.forEach((entryId, calledAt) -> entries.findById(entryId).ifPresent(en -> {
                waits.add(Duration.between(en.getJoinedAt(), calledAt).toMinutes());
                if (s.getType() == Station.Type.PHARMACY && en.getServedEnd() != null) {
                    pharmacyTat.add(Duration.between(en.getJoinedAt(), en.getServedEnd()).toMinutes());
                }
            }));
            Integer median = percentile(waits, 0.5);
            Integer p90 = percentile(waits, 0.9);
            String status = median == null ? "NORMAL" : median > 45 ? "OVER_TARGET" : median > 35 ? "NEAR_TARGET" : "NORMAL";
            stationKpis.add(new StationKpi(QueueQueries.ref(s, "en"), queries.waitingCount(s.getId()), median, p90, status));
        }
        for (Visit v : visits.findActiveOn(f, date)) {
            addDoorToDoctor(doorToDoctor, v, firstClinicServe);
        }
        visits.findAll().stream().filter(v -> v.getFacilityCode().equals(f) && v.getServiceDate().equals(date) && v.getStatus() == Visit.Status.COMPLETED)
                .forEach(v -> addDoorToDoctor(doorToDoctor, v, firstClinicServe));

        long due = checkedIn; // appointments-based no-show rate arrives with the pilot (E13.2)
        Double noShowRate = due == 0 ? null : 0.0;
        return new Summary(date, checkedIn, inHospital, done, noShowRate, percentile(doorToDoctor, 0.5), percentile(pharmacyTat, 0.5), null,
                Map.of("push_share", 0.0, "sms_share", 0.0, "failed_share", 0.0), stationKpis);
    }

    private static void addDoorToDoctor(List<Long> acc, Visit v, Map<UUID, Instant> firstClinicServe) {
        Instant serve = firstClinicServe.get(v.getId());
        if (serve != null && v.getOpenedAt() != null) {
            acc.add(Duration.between(v.getOpenedAt(), serve).toMinutes());
        }
    }

    static Integer percentile(List<Long> values, double p) {
        if (values.isEmpty()) {
            return null;
        }
        List<Long> sorted = values.stream().sorted().toList();
        int idx = (int) Math.min(sorted.size() - 1, Math.max(0, Math.ceil(p * sorted.size()) - 1));
        return sorted.get(idx).intValue();
    }
}
