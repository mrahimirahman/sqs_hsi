package my.gov.moh.hqs.core.queue;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** A visit's place in one station's queue (docs/spec/01 §2.3, §3.2). */
@Entity
@Table(name = "queue_entry")
public class QueueEntry {

    public enum Status { WAITING, CALLED, SKIPPED, NO_SHOW, SERVING, DONE, TRANSFERRED, CANCELLED }

    public enum Presence { PHYSICAL, VIRTUAL }

    public enum PharmacyStage { SCREENING, PREPARATION, READY, DISPENSED }

    @Id
    private UUID id;
    @Column(name = "visit_id", nullable = false)
    private UUID visitId;
    @Column(name = "step_id", nullable = false)
    private UUID stepId;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Column(name = "ticket_no", nullable = false)
    private String ticketNo;
    @Column(name = "series_code", nullable = false, length = 4)
    private String seriesCode;
    @Column(nullable = false)
    private String category = "STANDARD";
    @Column(nullable = false)
    private BigDecimal weight;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Presence presence = Presence.PHYSICAL;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.WAITING;
    @Column(name = "joined_at", nullable = false)
    private Instant joinedAt;
    @Column(name = "call_count", nullable = false)
    private int callCount;
    @Column(name = "last_called_at")
    private Instant lastCalledAt;
    @Column(name = "service_point_id")
    private String servicePointId;
    @Enumerated(EnumType.STRING)
    @Column(name = "pharmacy_stage")
    private PharmacyStage pharmacyStage;
    @Column(nullable = false)
    private boolean held;
    /** First seen at this station: the ticket QR scanned at the counter, or implied by serving (REQ-43). */
    @Column(name = "arrived_at")
    private Instant arrivedAt;
    @Column(name = "on_my_way_at")
    private Instant onMyWayAt;
    @Column(name = "held_since")
    private Instant heldSince;
    @Column(name = "five_left_sent", nullable = false)
    private boolean fiveLeftSent;
    @Column(name = "served_start")
    private Instant servedStart;
    @Column(name = "served_end")
    private Instant servedEnd;
    @Column(name = "transferred_to")
    private UUID transferredTo;
    /** Times the automatic no-show rule put the entry back at the end of the waiting list (V10, docs/spec/02 §6). */
    @Column(name = "requeue_count", nullable = false)
    private int requeueCount;
    /** Minutes after the appointment at check-in (or required arrival) when beyond the station's LATE_ARRIVAL_MIN; null = on time. */
    @Column(name = "late_min")
    private Integer lateMin;
    /** Wait predicted when the entry joined (V15, docs/spec/02 §7.1); compared with the actual wait at the first call. */
    @Column(name = "predicted_wait_min")
    private Integer predictedWaitMin;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    private long version;

    protected QueueEntry() {
    }

    public QueueEntry(UUID visitId, UUID stepId, String stationId, String ticketNo, String seriesCode, String category, BigDecimal weight,
                      Presence presence, PharmacyStage pharmacyStage, Instant now) {
        this.id = UUID.randomUUID();
        this.visitId = visitId;
        this.stepId = stepId;
        this.stationId = stationId;
        this.ticketNo = ticketNo;
        this.seriesCode = seriesCode;
        this.category = category == null ? "STANDARD" : category;
        this.weight = weight;
        this.presence = presence == null ? Presence.PHYSICAL : presence;
        this.pharmacyStage = pharmacyStage;
        this.joinedAt = now;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** EC-23: a WAITING entry takes the new category weight; ticket and series do not change. */
    public void reweigh(String category, BigDecimal weight, Instant now) {
        this.category = category;
        this.weight = weight;
        this.updatedAt = now;
    }

    /** Category URGENT at creation; later urgency is the visit flag (INV-6). */
    public boolean isUrgentCategory() {
        return "URGENT".equals(category);
    }

    /** Any category other than STANDARD: shown with a priority chip on displays and counted as priority. */
    public boolean isPriority() {
        return !"STANDARD".equals(category);
    }

    public void call(String servicePointId, Instant now) {
        this.status = Status.CALLED;
        this.callCount++;
        this.lastCalledAt = now;
        this.servicePointId = servicePointId;
        this.held = false;
        this.updatedAt = now;
    }

    public void skip(Instant now) { status = Status.SKIPPED; updatedAt = now; }
    public void noShow(Instant now) { status = Status.NO_SHOW; held = true; heldSince = now; updatedAt = now; }
    public void reinstate(Instant now) { status = Status.CALLED; held = false; updatedAt = now; }
    public void rejoin(Instant now) { status = Status.WAITING; held = false; callCount = 0; joinedAt = now; servicePointId = null; updatedAt = now; }
    public void serveStart(Instant now) { status = Status.SERVING; if (servedStart == null) servedStart = now; if (arrivedAt == null) arrivedAt = now; updatedAt = now; }
    public void done(Instant now) { if (servedStart == null) servedStart = lastCalledAt != null ? lastCalledAt : now; if (arrivedAt == null) arrivedAt = servedStart; status = Status.DONE; servedEnd = now; if (pharmacyStage != null) pharmacyStage = PharmacyStage.DISPENSED; updatedAt = now; }
    public void cancel(Instant now) { status = Status.CANCELLED; updatedAt = now; }
    public void transferTo(UUID newEntryId, Instant now) { status = Status.TRANSFERRED; transferredTo = newEntryId; updatedAt = now; }
    public void setPharmacyStage(PharmacyStage stage, Instant now) { this.pharmacyStage = stage; updatedAt = now; }
    public void hold(Instant now) { held = true; heldSince = now; updatedAt = now; }
    public void release(Instant now) { held = false; heldSince = null; updatedAt = now; }
    public void markFiveLeftSent() { fiveLeftSent = true; }
    public void setPresence(Presence presence, Instant now) { this.presence = presence; updatedAt = now; }
    public void onMyWay(Instant now) { if (onMyWayAt == null) onMyWayAt = now; updatedAt = now; }
    /** EC-08 "keep position": the transferred entry carries the original joining time. */
    public void keepPosition(Instant originalJoinedAt, Instant now) { if (originalJoinedAt != null) joinedAt = originalJoinedAt; updatedAt = now; }

    /**
     * Automatic no-show rule, first strike: back to WAITING at the end of the order with the same number. The call
     * count starts again so the rule needs the configured number of calls once more before it releases the entry.
     */
    public void requeue(Instant now) {
        status = Status.WAITING;
        held = false;
        heldSince = null;
        callCount = 0;
        joinedAt = now;
        servicePointId = null;
        onMyWayAt = null;
        requeueCount++;
        updatedAt = now;
    }

    /**
     * Late arrival rule: the priority weight is dropped to standard and the joining time is not earlier than the
     * check-in (or arrival) time, so an early appointment does not buy a place ahead of patients who came on time.
     * The category stays for display; urgency (INV-6) is not affected.
     */
    public void markLate(int minutesLate, BigDecimal standardWeight, Instant joinNotBefore, Instant now) {
        this.lateMin = Math.max(1, minutesLate);
        this.weight = standardWeight;
        if (joinNotBefore != null && joinNotBefore.isAfter(joinedAt)) {
            joinedAt = joinNotBefore;
        }
        updatedAt = now;
    }

    public boolean isLate() {
        return lateMin != null;
    }

    /** Records the arrival once; a later scan keeps the first time. The patient is in person from now on. */
    public boolean arrive(Instant now) {
        if (arrivedAt != null) {
            return false;
        }
        arrivedAt = now;
        presence = Presence.PHYSICAL;
        updatedAt = now;
        return true;
    }

    public boolean isLive() {
        return status == Status.WAITING || status == Status.CALLED || status == Status.SKIPPED || status == Status.NO_SHOW || status == Status.SERVING;
    }

    public UUID getId() { return id; }
    public UUID getVisitId() { return visitId; }
    public UUID getStepId() { return stepId; }
    public String getStationId() { return stationId; }
    public String getTicketNo() { return ticketNo; }
    public String getSeriesCode() { return seriesCode; }
    public String getCategory() { return category; }
    public BigDecimal getWeight() { return weight; }
    public Presence getPresence() { return presence; }
    public Status getStatus() { return status; }
    public Instant getJoinedAt() { return joinedAt; }
    public int getCallCount() { return callCount; }
    public Instant getLastCalledAt() { return lastCalledAt; }
    public String getServicePointId() { return servicePointId; }
    public PharmacyStage getPharmacyStage() { return pharmacyStage; }
    public boolean isHeld() { return held; }
    public Instant getHeldSince() { return heldSince; }
    public Instant getOnMyWayAt() { return onMyWayAt; }
    public boolean isFiveLeftSent() { return fiveLeftSent; }
    public Instant getServedStart() { return servedStart; }
    public Instant getArrivedAt() { return arrivedAt; }
    public Instant getServedEnd() { return servedEnd; }
    public UUID getTransferredTo() { return transferredTo; }
    public int getRequeueCount() { return requeueCount; }
    public Integer getLateMin() { return lateMin; }
    public Integer getPredictedWaitMin() { return predictedWaitMin; }
    public void setPredictedWaitMin(Integer predictedWaitMin) { this.predictedWaitMin = predictedWaitMin; }
}
