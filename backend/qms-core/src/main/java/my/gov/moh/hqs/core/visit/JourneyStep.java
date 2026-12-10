package my.gov.moh.hqs.core.visit;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/** One station in a visit's journey (docs/spec/01 §2.3, docs/spec/03). */
@Entity
@Table(name = "journey_step")
public class JourneyStep {

    public enum Origin { APPOINTMENT, RULE, HIS_ORDER, STAFF }

    public enum Status { PLANNED, READY, ACTIVE, DONE, SKIPPED, CANCELLED }

    @Id
    private UUID id;
    @Column(name = "visit_id", nullable = false)
    private UUID visitId;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Column(nullable = false)
    private int seq;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Origin origin;
    @Column(name = "appointment_id")
    private UUID appointmentId;
    @Column(name = "his_order_id")
    private UUID hisOrderId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.PLANNED;
    @Column(name = "allow_early_by")
    private String allowEarlyBy;
    @Column(name = "started_at")
    private Instant startedAt;
    @Column(name = "ended_at")
    private Instant endedAt;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "journey_step_dependency", joinColumns = @JoinColumn(name = "step_id"))
    @Column(name = "depends_on_step_id")
    private Set<UUID> dependsOn = new HashSet<>();

    protected JourneyStep() {
    }

    public JourneyStep(UUID visitId, String stationId, int seq, Origin origin, UUID appointmentId, UUID hisOrderId) {
        this.id = UUID.randomUUID();
        this.visitId = visitId;
        this.stationId = stationId;
        this.seq = seq;
        this.origin = origin;
        this.appointmentId = appointmentId;
        this.hisOrderId = hisOrderId;
    }

    public void dependOn(JourneyStep other) {
        if (other != null && !other.id.equals(id)) {
            dependsOn.add(other.id);
        }
    }

    public boolean isFinished() {
        return status == Status.DONE || status == Status.SKIPPED || status == Status.CANCELLED;
    }

    public boolean isPendingOrLive() {
        return status == Status.PLANNED || status == Status.READY || status == Status.ACTIVE;
    }

    public void setSeq(int seq) { this.seq = seq; }
    public void ready() { if (status == Status.PLANNED) status = Status.READY; }
    public void activate(Instant now) { status = Status.ACTIVE; if (startedAt == null) startedAt = now; }
    public void done(Instant now) { status = Status.DONE; endedAt = now; }
    public void skip(Instant now) { status = Status.SKIPPED; endedAt = now; }
    public void cancel(Instant now) { status = Status.CANCELLED; endedAt = now; }
    public void allowEarly(String staffId) { this.allowEarlyBy = staffId; }

    public UUID getId() { return id; }
    public UUID getVisitId() { return visitId; }
    public String getStationId() { return stationId; }
    public int getSeq() { return seq; }
    public Origin getOrigin() { return origin; }
    public UUID getAppointmentId() { return appointmentId; }
    public UUID getHisOrderId() { return hisOrderId; }
    public Status getStatus() { return status; }
    public String getAllowEarlyBy() { return allowEarlyBy; }
    public Instant getStartedAt() { return startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public Set<UUID> getDependsOn() { return dependsOn; }
}
