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

    public record StationRef(String id, String name, String type) {
    }

    public record ServicePointRef(String id, String label) {
    }

    public record StepView(int seq, StationRef station, String status, String hint, Instant appointmentAt, Instant startedAt, Instant endedAt,
                           Instant arrivedAt) {
    }

    public record EntryView(UUID entryId, String ticket, String series, String status, boolean eligible, String reason, String category, boolean urgent,
                            int callCount, Integer waitingMin, Instant joinedAt, Instant appointmentAt, String pharmacyStage, String presence,
                            PatientRef patient, ServicePointRef servicePoint, List<StepView> journey, Instant calledAt, UUID visitId,
                            Instant arrivedAt, Instant onMyWayAt, boolean held) {
    }

    public record Counts(int waiting, int called, int done, int noShow, int priority) {
    }

    public record StationQueue(Map<String, Object> station, Counts counts, List<EntryView> entries, List<EntryView> nowCalling, Instant updatedAt) {
    }

    public record Position(StationRef station, String entryStatus, Integer position, Integer ahead, Integer estimateMin, String nowCalling,
                           String servicePoint, boolean held, String pharmacyStage) {
    }

    /** {@code series} with its BM/EN name and counters text, so a registration TV can say "Pangkal 3 · Kaunter 8–10" (REQ-38). */
    public record DisplayCall(String ticket, String stationId, Map<String, String> stationName, String servicePointLabel, boolean priority, Instant at,
                              String series, Map<String, String> seriesName, Map<String, String> counters) {
    }
}
