package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.visit.PatientRef;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Read models shared with the display and analytics modules and the controllers (docs/spec/04 schemas). */
public final class QueueViews {

    private QueueViews() {
    }

    /** {@code name} is in the requested language; {@code nameEn} lets a client that switches language show English without a refetch. */
    public record StationRef(String id, String name, String type, String nameEn) {
        public StationRef(String id, String name, String type) {
            this(id, name, type, null);
        }
    }

    public record ServicePointRef(String id, String label) {
    }

    /** A room or counter as the call panel sees it: open or closed, and on break ("Rehat", API-S23..S25). */
    public record ServicePointState(String id, String label, String stationId, String status, boolean paused, Instant pausedAt, String pausedBy,
                                    String pauseReason) {
    }

    /** API-S25: who call-next would pick now ({@code next} null when nobody is eligible), with the point's state. */
    public record NextPreview(ServicePointState servicePoint, EntryView next, Instant at) {
    }

    public record StepView(int seq, StationRef station, String status, String hint, Instant appointmentAt, Instant startedAt, Instant endedAt,
                           Instant arrivedAt) {
    }

    public record EntryView(UUID entryId, String ticket, String series, String status, boolean eligible, String reason, String category, boolean urgent,
                            int callCount, Integer waitingMin, Instant joinedAt, Instant appointmentAt, String pharmacyStage, String presence,
                            PatientRef patient, ServicePointRef servicePoint, List<StepView> journey, Instant calledAt, UUID visitId,
                            Instant arrivedAt, Instant onMyWayAt, boolean held, boolean late, Integer lateMin, int requeueCount, Integer groupSize) {
    }

    public record Counts(int waiting, int called, int done, int noShow, int priority) {
    }

    public record StationQueue(Map<String, Object> station, Counts counts, List<EntryView> entries, List<EntryView> nowCalling, Instant updatedAt) {
    }

    /**
     * Tracker position (API-P03, EV tracker.position). {@code estimateMin} stays the single rounded figure; the range is
     * median..P80 of the blended prediction, {@code estimateSource} live|history|blend, {@code estimateConfidence}
     * low|medium|high (docs/spec/02 §7.1).
     */
    public record Position(StationRef station, String entryStatus, Integer position, Integer ahead, Integer estimateMin, String nowCalling,
                           String servicePoint, boolean held, String pharmacyStage, boolean late, EstimateRange estimateRange,
                           String estimateSource, String estimateConfidence) {
    }

    public record EstimateRange(int low, int high) {
    }

    /** Expected wait for someone {@code ahead} places back (the call panel shows it for the last person in the queue). */
    public record ExpectedWait(int ahead, int estimateMin, EstimateRange range, String source, String confidence, long activePoints) {
    }

    /** {@code series} with its BM/EN name and counters text, so a registration TV can say "Pangkal 3 · Kaunter 8–10" (REQ-38). */
    public record DisplayCall(String ticket, String stationId, Map<String, String> stationName, String servicePointLabel, boolean priority, Instant at,
                              String series, Map<String, String> seriesName, Map<String, String> counters) {
    }
}
