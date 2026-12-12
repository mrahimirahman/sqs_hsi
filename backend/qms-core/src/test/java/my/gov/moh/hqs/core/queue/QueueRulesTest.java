package my.gov.moh.hqs.core.queue;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static my.gov.moh.hqs.core.queue.QueueRules.AutoAction.NONE;
import static my.gov.moh.hqs.core.queue.QueueRules.AutoAction.RELEASE;
import static my.gov.moh.hqs.core.queue.QueueRules.AutoAction.REQUEUE;
import static org.assertj.core.api.Assertions.assertThat;

/** Queue rules per station (docs/spec/02 §6): automatic no-show and late arrival, with fixed times. */
class QueueRulesTest {

    private static final Instant T0 = Instant.parse("2026-12-11T02:00:00Z");
    private static final Duration TIMEOUT = Duration.ofMinutes(3);

    @Test
    void autoNoShowWaitsForTheCallsAndTheTimeout() {
        // MAX_CALLS 3, station default: not yet after 2 calls, nor before CALL_TIMEOUT_MIN
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 2, T0, 0, null, 3, true, TIMEOUT, T0.plusSeconds(600))).isEqualTo(NONE);
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 3, T0, 0, null, 3, true, TIMEOUT, T0.plusSeconds(179))).isEqualTo(NONE);
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 3, T0, 0, null, 3, true, TIMEOUT, T0.plusSeconds(180))).isEqualTo(REQUEUE);
        // the station's own "missed calls before auto-skip" overrides MAX_CALLS
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 1, T0, 0, 1, 3, true, TIMEOUT, T0.plusSeconds(200))).isEqualTo(REQUEUE);
    }

    @Test
    void requeueOnceThenRelease() {
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 1, T0, 1, 1, 3, true, TIMEOUT, T0.plusSeconds(200))).isEqualTo(RELEASE);
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 1, T0, 0, 1, 3, false, TIMEOUT, T0.plusSeconds(200))).as("re-queue off").isEqualTo(RELEASE);
    }

    @Test
    void onlyCalledEntriesAreTouched() {
        for (QueueEntry.Status s : new QueueEntry.Status[] {QueueEntry.Status.SERVING, QueueEntry.Status.SKIPPED, QueueEntry.Status.WAITING, QueueEntry.Status.NO_SHOW}) {
            assertThat(QueueRules.autoNoShow(s, 5, T0, 0, 1, 3, true, TIMEOUT, T0.plusSeconds(3600))).as(s.name()).isEqualTo(NONE);
        }
        assertThat(QueueRules.autoNoShow(QueueEntry.Status.CALLED, 5, null, 0, 1, 3, true, TIMEOUT, T0)).isEqualTo(NONE);
    }

    @Test
    void lateArrivalIsStrictlyMoreThanTheGrace() {
        Instant appt = T0;
        assertThat(QueueRules.minutesLate(appt, appt.plusSeconds(15 * 60), 15)).as("exactly 15 min is on time").isNull();
        assertThat(QueueRules.minutesLate(appt, appt.plusSeconds(15 * 60 + 1), 15)).isEqualTo(15);
        assertThat(QueueRules.minutesLate(appt, appt.plusSeconds(40 * 60), 15)).isEqualTo(40);
        assertThat(QueueRules.minutesLate(appt, appt.minusSeconds(3600), 15)).as("early").isNull();
        assertThat(QueueRules.minutesLate(appt, appt.plusSeconds(3600), null)).as("rule off").isNull();
        assertThat(QueueRules.minutesLate(null, appt, 15)).as("walk-in").isNull();
    }

    @Test
    void aLateEntryTakesStandardWeightAndTheLaterJoiningTime() {
        QueueEntry e = new QueueEntry(UUID.randomUUID(), UUID.randomUUID(), "CLN-ORT", "C0001", "C", "ELDERLY", new BigDecimal("2.0"),
                QueueEntry.Presence.PHYSICAL, null, T0);
        e.markLate(40, BigDecimal.ONE, T0.plusSeconds(60), T0.plusSeconds(60));
        assertThat(e.isLate()).isTrue();
        assertThat(e.getLateMin()).isEqualTo(40);
        assertThat(e.getWeight()).isEqualByComparingTo("1.0");
        assertThat(e.getCategory()).as("category kept for display").isEqualTo("ELDERLY");
        assertThat(e.getJoinedAt()).isEqualTo(T0.plusSeconds(60));
        // an earlier reference never moves the joining time forward in the queue
        e.markLate(40, BigDecimal.ONE, T0, T0.plusSeconds(120));
        assertThat(e.getJoinedAt()).isEqualTo(T0.plusSeconds(60));
    }

    @Test
    void requeueKeepsTheNumberAndStartsTheCallsAgain() {
        QueueEntry e = new QueueEntry(UUID.randomUUID(), UUID.randomUUID(), "CLN-ORT", "A0007", "A", "STANDARD", BigDecimal.ONE,
                QueueEntry.Presence.PHYSICAL, null, T0);
        e.call("ORT-R3", T0.plusSeconds(60));
        e.requeue(T0.plusSeconds(400));
        assertThat(e.getStatus()).isEqualTo(QueueEntry.Status.WAITING);
        assertThat(e.getTicketNo()).isEqualTo("A0007");
        assertThat(e.getCallCount()).isZero();
        assertThat(e.getRequeueCount()).isEqualTo(1);
        assertThat(e.getServicePointId()).isNull();
        assertThat(e.getJoinedAt()).isEqualTo(T0.plusSeconds(400));
    }
}
