package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.visit.JourneyStep;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

/** Eligibility and ordering (docs/spec/02 §2–3). Pure functions so the rules can be unit-tested with a fixed clock. */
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
        double minutes = Math.max(0, Duration.between(e.getJoinedAt(), now).toSeconds()) / 60.0;
        return e.getWeight().doubleValue() * minutes;
    }

    /** Urgent first (FIFO), then weighted waiting time descending, then joined_at, then ticket. */
    public static Comparator<QueueEntry> order(Instant now, Map<UUID, Boolean> urgentByVisit) {
        return urgentFirst(urgentByVisit)
                .thenComparing((QueueEntry e) -> -effectiveWait(e, now))
                .thenComparing(QueueEntry::getJoinedAt)
                .thenComparing(QueueEntry::getTicketNo);
    }

    /** Series with FIFO ordering (e.g. HSI's priority counters 8–10): urgent first, then strictly by arrival. */
    public static Comparator<QueueEntry> fifo(Map<UUID, Boolean> urgentByVisit) {
        return urgentFirst(urgentByVisit).thenComparing(QueueEntry::getJoinedAt).thenComparing(QueueEntry::getTicketNo);
    }

    private static Comparator<QueueEntry> urgentFirst(Map<UUID, Boolean> urgentByVisit) {
        Comparator<QueueEntry> first = Comparator.comparing((QueueEntry e) -> !isUrgent(e, urgentByVisit));
        return first.thenComparing((QueueEntry e) -> isUrgent(e, urgentByVisit) ? e.getJoinedAt() : Instant.EPOCH);
    }

    private static boolean isUrgent(QueueEntry e, Map<UUID, Boolean> urgentByVisit) {
        return e.isUrgentCategory() || urgentByVisit.getOrDefault(e.getVisitId(), false);
    }

    public static List<QueueEntry> sorted(List<QueueEntry> entries, Instant now, Map<UUID, Boolean> urgentByVisit) {
        return entries.stream().sorted(order(now, urgentByVisit)).toList();
    }

    public static List<QueueEntry> sortedFifo(List<QueueEntry> entries, Map<UUID, Boolean> urgentByVisit) {
        return entries.stream().sorted(fifo(urgentByVisit)).toList();
    }
}
