package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.visit.JourneyStep;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Eligibility and ordering (docs/spec/02 §2–3). Pure functions so the rules can be unit-tested with a fixed clock.
 * The {@code joinedAt} function lets a caller substitute a family group's anchor time (the earliest member's
 * {@code joined_at}) so siblings sort adjacent (REQ-62, docs/spec/02 §13); the default is the entry's own time.
 */
public final class OrderingPolicy {

    private OrderingPolicy() {
    }

    /** Eligible for call-next: WAITING, step live, pharmacy READY, not held, station open, arrived where the station requires it. */
    public static Predicate<QueueEntry> eligible(Station station, Map<UUID, JourneyStep.Status> stepStatus, boolean urgentVisit) {
        return e -> e.getStatus() == QueueEntry.Status.WAITING
                && station.isOpen()
                && stepStatus.getOrDefault(e.getStepId(), JourneyStep.Status.PLANNED) == JourneyStep.Status.ACTIVE
                && (station.getType() != Station.Type.PHARMACY || e.getPharmacyStage() == QueueEntry.PharmacyStage.READY)
                && (!e.isHeld() || e.getPresence() == QueueEntry.Presence.PHYSICAL)
                && (!station.isArrivalRequired() || e.getArrivedAt() != null);
    }

    public static double effectiveWait(QueueEntry e, Instant now) {
        return effectiveWait(e, now, e.getJoinedAt());
    }

    /** weight × minutes waited since {@code joinedAt} (the entry's own time, or its family group's anchor). */
    public static double effectiveWait(QueueEntry e, Instant now, Instant joinedAt) {
        double minutes = Math.max(0, Duration.between(joinedAt, now).toSeconds()) / 60.0;
        return e.getWeight().doubleValue() * minutes;
    }

    /** Urgent first (FIFO), then weighted waiting time descending, then joined_at, then ticket. */
    public static Comparator<QueueEntry> order(Instant now, Map<UUID, Boolean> urgentByVisit) {
        return order(now, urgentByVisit, QueueEntry::getJoinedAt);
    }

    public static Comparator<QueueEntry> order(Instant now, Map<UUID, Boolean> urgentByVisit, Function<QueueEntry, Instant> joinedAt) {
        return urgentFirst(urgentByVisit)
                .thenComparing((QueueEntry e) -> -effectiveWait(e, now, joinedAt.apply(e)))
                .thenComparing(joinedAt)
                .thenComparing(QueueEntry::getTicketNo);
    }

    /** Series with FIFO ordering (e.g. HSI's priority counters 8–10): urgent first, then strictly by arrival. */
    public static Comparator<QueueEntry> fifo(Map<UUID, Boolean> urgentByVisit) {
        return fifo(urgentByVisit, QueueEntry::getJoinedAt);
    }

    public static Comparator<QueueEntry> fifo(Map<UUID, Boolean> urgentByVisit, Function<QueueEntry, Instant> joinedAt) {
        return urgentFirst(urgentByVisit).thenComparing(joinedAt).thenComparing(QueueEntry::getTicketNo);
    }

    private static Comparator<QueueEntry> urgentFirst(Map<UUID, Boolean> urgentByVisit) {
        Comparator<QueueEntry> first = Comparator.comparing((QueueEntry e) -> !isUrgent(e, urgentByVisit));
        return first.thenComparing((QueueEntry e) -> isUrgent(e, urgentByVisit) ? e.getJoinedAt() : Instant.EPOCH);
    }

    static boolean isUrgent(QueueEntry e, Map<UUID, Boolean> urgentByVisit) {
        return e.isUrgentCategory() || urgentByVisit.getOrDefault(e.getVisitId(), false);
    }

    public static List<QueueEntry> sorted(List<QueueEntry> entries, Instant now, Map<UUID, Boolean> urgentByVisit) {
        return sorted(entries, now, urgentByVisit, QueueEntry::getJoinedAt);
    }

    public static List<QueueEntry> sorted(List<QueueEntry> entries, Instant now, Map<UUID, Boolean> urgentByVisit, Function<QueueEntry, Instant> joinedAt) {
        return entries.stream().sorted(order(now, urgentByVisit, joinedAt)).toList();
    }

    public static List<QueueEntry> sortedFifo(List<QueueEntry> entries, Map<UUID, Boolean> urgentByVisit) {
        return sortedFifo(entries, urgentByVisit, QueueEntry::getJoinedAt);
    }

    public static List<QueueEntry> sortedFifo(List<QueueEntry> entries, Map<UUID, Boolean> urgentByVisit, Function<QueueEntry, Instant> joinedAt) {
        return entries.stream().sorted(fifo(urgentByVisit, joinedAt)).toList();
    }
}
