package my.gov.moh.hqs.core.display;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.ServicePoint;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueRepositories;
import my.gov.moh.hqs.core.queue.QueueViews;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Polling snapshots for TV and door displays (API-D05, API-D07). Numbers only (INV-9). */
@Service
@Transactional(readOnly = true)
public class DisplayQueries {

    public record DisplaySnapshot(List<QueueViews.DisplayCall> nowCalling, List<QueueViews.DisplayCall> recent, List<QueueViews.StationRef> stations, Instant updatedAt) {
    }

    /** {@code paused}: the room is on break ("Rehat", API-S23); the door shows no number while it is. */
    public record DoorSnapshot(QueueViews.ServicePointRef servicePoint, QueueViews.StationRef station, String current, List<String> next,
                               boolean paused, Instant pausedAt, String pauseReason, Instant updatedAt) {
    }

    private final QueueRepositories.Entries entries;
    private final QueueQueries queries;
    private final StationService stations;
    private final NumberingService numbering;
    private final Clock clock;

    public DisplayQueries(QueueRepositories.Entries entries, QueueQueries queries, StationService stations, NumberingService numbering, Clock clock) {
        this.entries = entries;
        this.queries = queries;
        this.stations = stations;
        this.numbering = numbering;
        this.clock = clock;
    }

    public DisplaySnapshot tv(List<String> stationIds) {
        Instant now = Instant.now(clock);
        List<QueueViews.DisplayCall> nowCalling = new ArrayList<>();
        List<QueueViews.StationRef> refs = new ArrayList<>();
        for (String id : stationIds) {
            Station s = stations.station(id);
            refs.add(QueueQueries.ref(s, "ms"));
            for (QueueEntry e : entries.calledAtStation(id)) {
                nowCalling.add(call(e, s));
            }
        }
        List<QueueViews.DisplayCall> recent = entries.recentCalls(stationIds, now.minus(Duration.ofHours(2))).stream()
                .filter(e -> e.getStatus() != QueueEntry.Status.CALLED && e.getStatus() != QueueEntry.Status.SERVING)
                .map(e -> call(e, stations.station(e.getStationId()))).toList();
        return new DisplaySnapshot(nowCalling, recent, refs, now);
    }

    public DoorSnapshot door(String servicePointId) {
        ServicePoint sp = stations.servicePoint(servicePointId);
        Station s = stations.station(sp.getStationId());
        String current = entries.currentAtServicePoint(servicePointId).map(QueueEntry::getTicketNo).orElse(null);
        List<String> next = queries.orderedEligible(s.getId()).stream().limit(3).map(QueueEntry::getTicketNo).toList();
        return new DoorSnapshot(QueueQueries.spRef(sp), QueueQueries.ref(s, "ms"), current, next, sp.isPaused(), sp.getPausedAt(), sp.getPauseReason(),
                Instant.now(clock));
    }

    private QueueViews.DisplayCall call(QueueEntry e, Station s) {
        String label = e.getServicePointId() == null ? "" : stations.servicePoint(e.getServicePointId()).getLabel();
        return new QueueViews.DisplayCall(e.getTicketNo(), s.getId(), Map.of("ms", s.getNameBm(), "en", s.getNameEn()), label, e.isPriority(), e.getLastCalledAt(),
                e.getSeriesCode(), seriesText(e.getSeriesCode(), TicketSeries::getNameBm, TicketSeries::getNameEn),
                seriesText(e.getSeriesCode(), TicketSeries::getCountersBm, TicketSeries::getCountersEn));
    }

    private Map<String, String> seriesText(String code, java.util.function.Function<TicketSeries, String> ms, java.util.function.Function<TicketSeries, String> en) {
        return numbering.series(code).filter(s -> ms.apply(s) != null && en.apply(s) != null)
                .map(s -> Map.of("ms", ms.apply(s), "en", en.apply(s))).orElse(null);
    }
}
