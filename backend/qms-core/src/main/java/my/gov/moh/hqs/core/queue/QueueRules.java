package my.gov.moh.hqs.core.queue;

import java.time.Duration;
import java.time.Instant;

/**
 * The two per-station queue rules (docs/spec/02 §6, "Peraturan giliran"), as pure functions so they can be unit-tested
 * with fixed times. {@link QueueService} applies the outcome.
 */
public final class QueueRules {

    private QueueRules() {
    }

    /** What the automatic no-show sweep does with one CALLED entry. */
    public enum AutoAction { NONE, REQUEUE, RELEASE }

    /**
     * Automatic no-show: due when the entry has been called at least {@code afterCalls} times and {@code timeout} has
     * passed since the last call without serve-start. The first time it is re-queued (when {@code requeueOnce}), after
     * that it is released as NO_SHOW.
     *
     * @param afterCalls the station's "missed calls before auto-skip"; null means {@code maxCalls}
     */
    public static AutoAction autoNoShow(QueueEntry.Status status, int callCount, Instant lastCalledAt, int requeueCount,
                                        Integer afterCalls, int maxCalls, boolean requeueOnce, Duration timeout, Instant now) {
        if (status != QueueEntry.Status.CALLED || lastCalledAt == null) {
            return AutoAction.NONE;
        }
        int needed = Math.max(1, afterCalls != null ? afterCalls : maxCalls);
        if (callCount < needed || now.isBefore(lastCalledAt.plus(timeout))) {
            return AutoAction.NONE;
        }
        return requeueOnce && requeueCount == 0 ? AutoAction.REQUEUE : AutoAction.RELEASE;
    }

    /**
     * Late arrival: minutes late when {@code reference} (check-in or required arrival) is more than {@code lateArrivalMin}
     * minutes after the appointment; null when on time, without an appointment, or with the rule off.
     */
    public static Integer minutesLate(Instant appointmentAt, Instant reference, Integer lateArrivalMin) {
        if (appointmentAt == null || reference == null || lateArrivalMin == null || lateArrivalMin <= 0) {
            return null;
        }
        Duration late = Duration.between(appointmentAt, reference);
        return late.compareTo(Duration.ofMinutes(lateArrivalMin)) > 0 ? (int) late.toMinutes() : null;
    }
}
