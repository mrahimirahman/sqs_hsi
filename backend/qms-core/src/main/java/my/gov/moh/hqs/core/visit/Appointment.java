package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** An HIS appointment (MSG-02/03); states per docs/spec/01 §3.3. */
@Entity
@Table(name = "appointment")
public class Appointment {

    public enum Status { SCHEDULED, CONFIRMED, RESCHEDULE_REQUESTED, CHECKED_IN, FULFILLED, NO_SHOW, RESCHEDULED, CANCELLED }

    public enum Confirmation { NONE, CONFIRMED, RESCHEDULE_REQUESTED }

    @Id
    private UUID id;
    @Column(name = "his_appt_id", nullable = false)
    private String hisApptId;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Column(name = "scheduled_at", nullable = false)
    private Instant scheduledAt;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.SCHEDULED;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Confirmation confirmation = Confirmation.NONE;
    @Column(name = "superseded_by")
    private String supersededBy;
    @Column(name = "source_message_id")
    private String sourceMessageId;
    @Column(name = "source_occurred_at")
    private Instant sourceOccurredAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Appointment() {
    }

    public Appointment(String hisApptId, UUID patientId, String stationId, Instant scheduledAt, LocalDate serviceDate, Instant now) {
        this.id = UUID.randomUUID();
        this.hisApptId = hisApptId;
        this.patientId = patientId;
        this.stationId = stationId;
        this.scheduledAt = scheduledAt;
        this.serviceDate = serviceDate;
        this.updatedAt = now;
    }

    public void reschedule(String stationId, Instant scheduledAt, LocalDate serviceDate, String sourceMessageId, Instant occurredAt, Instant now) {
        this.stationId = stationId;
        this.scheduledAt = scheduledAt;
        this.serviceDate = serviceDate;
        this.sourceMessageId = sourceMessageId;
        this.sourceOccurredAt = occurredAt;
        this.updatedAt = now;
    }

    public boolean isOpen() {
        return status == Status.SCHEDULED || status == Status.CONFIRMED || status == Status.RESCHEDULE_REQUESTED;
    }

    public boolean isOlderSource(Instant occurredAt) {
        return sourceOccurredAt != null && occurredAt != null && occurredAt.isBefore(sourceOccurredAt);
    }

    public void markCheckedIn(Instant now) { this.status = Status.CHECKED_IN; this.updatedAt = now; }
    public void markFulfilled(Instant now) { this.status = Status.FULFILLED; this.updatedAt = now; }
    public void cancel(String sourceMessageId, Instant now) { this.status = Status.CANCELLED; this.sourceMessageId = sourceMessageId; this.updatedAt = now; }
    public void confirm(Instant now) { this.status = Status.CONFIRMED; this.confirmation = Confirmation.CONFIRMED; this.updatedAt = now; }
    public void setSource(String sourceMessageId, Instant occurredAt) { this.sourceMessageId = sourceMessageId; this.sourceOccurredAt = occurredAt; }

    public UUID getId() { return id; }
    public String getHisApptId() { return hisApptId; }
    public UUID getPatientId() { return patientId; }
    public String getStationId() { return stationId; }
    public Instant getScheduledAt() { return scheduledAt; }
    public LocalDate getServiceDate() { return serviceDate; }
    public Status getStatus() { return status; }
    public Confirmation getConfirmation() { return confirmation; }
}
