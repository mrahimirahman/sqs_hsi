package my.gov.moh.hqs.core.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * One appointment reminder per patient and service date (V12): the idempotency key of the daily job and what the
 * admin list shows. No name, MRN or phone (docs/spec/08 §6).
 */
@Entity
@Table(name = "reminder_sent")
public class ReminderSent {

    public static final String KIND = "APPOINTMENT_REMINDER";

    public enum LinkKind { DAFTAR, LANDING }

    public enum Trigger { SCHEDULE, ADMIN }

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Column(nullable = false)
    private String kind = KIND;
    @Column(name = "appointment_id", nullable = false)
    private UUID appointmentId;
    @Column(name = "visit_id")
    private UUID visitId;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Column(name = "scheduled_at", nullable = false)
    private Instant scheduledAt;
    @Column(name = "appointment_count", nullable = false)
    private int appointmentCount;
    @Column(name = "location_code")
    private String locationCode;
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    @Column(name = "link_kind", nullable = false)
    private LinkKind linkKind;
    @Column(nullable = false)
    private int subscriptions;
    @jakarta.persistence.Enumerated(jakarta.persistence.EnumType.STRING)
    @Column(name = "triggered_by", nullable = false)
    private Trigger triggeredBy;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ReminderSent() {
    }

    public ReminderSent(String facilityCode, UUID patientId, LocalDate serviceDate, UUID appointmentId, UUID visitId, String stationId,
                        Instant scheduledAt, int appointmentCount, String locationCode, LinkKind linkKind, int subscriptions, Trigger triggeredBy,
                        Instant now) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.patientId = patientId;
        this.serviceDate = serviceDate;
        this.appointmentId = appointmentId;
        this.visitId = visitId;
        this.stationId = stationId;
        this.scheduledAt = scheduledAt;
        this.appointmentCount = appointmentCount;
        this.locationCode = locationCode;
        this.linkKind = linkKind;
        this.subscriptions = subscriptions;
        this.triggeredBy = triggeredBy;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public UUID getPatientId() { return patientId; }
    public LocalDate getServiceDate() { return serviceDate; }
    public String getKind() { return kind; }
    public UUID getAppointmentId() { return appointmentId; }
    public UUID getVisitId() { return visitId; }
    public String getStationId() { return stationId; }
    public Instant getScheduledAt() { return scheduledAt; }
    public int getAppointmentCount() { return appointmentCount; }
    public String getLocationCode() { return locationCode; }
    public LinkKind getLinkKind() { return linkKind; }
    public int getSubscriptions() { return subscriptions; }
    public Trigger getTriggeredBy() { return triggeredBy; }
    public Instant getCreatedAt() { return createdAt; }
}
