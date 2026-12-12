package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** One patient-day at one facility: the single queue identity (REQ-01). States per docs/spec/01 §3.1. */
@Entity
@Table(name = "visit")
public class Visit {

    public enum Status { PLANNED, CHECKED_IN, IN_PROGRESS, COMPLETED, ABANDONED, CANCELLED }

    public enum Channel { KIOSK, COUNTER, SELF_QR, HIS }

    public enum Presence { PHYSICAL, VIRTUAL }

    @Id
    private UUID id;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status;
    @Enumerated(EnumType.STRING)
    @Column(name = "check_in_channel")
    private Channel checkInChannel;
    @Column(name = "priority_category", nullable = false)
    private String priorityCategory = "STANDARD";
    @Column(nullable = false)
    private boolean urgent;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Presence presence = Presence.PHYSICAL;
    @Column(nullable = false)
    private String language = "ms";
    @Column(name = "ticket_no")
    private String ticketNo;
    @Column(name = "series_code")
    private String seriesCode;
    @Column(name = "issuing_location")
    private String issuingLocation;
    /** Encounter opened and fee settled (or exempt) at self-check-in: the journey skips the registration counter (docs/spec/13). */
    @Column(name = "self_paid", nullable = false)
    private boolean selfPaid;
    @Column(name = "his_encounter_id")
    private String hisEncounterId;
    /** Family group (REQ-62, V17): visits registered together by one guardian; adjacent in the queue, shown together on the tracker. */
    @Column(name = "group_id")
    private UUID groupId;
    @Column(name = "companion_phone_enc")
    private String companionPhoneEnc;
    @Column(name = "opened_at")
    private Instant openedAt;
    @Column(name = "closed_at")
    private Instant closedAt;
    @Column(name = "feedback_score")
    private Short feedbackScore;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Version
    private long version;

    protected Visit() {
    }

    public static Visit planned(UUID patientId, String facilityCode, LocalDate serviceDate, Instant now) {
        Visit v = new Visit();
        v.id = UUID.randomUUID();
        v.patientId = patientId;
        v.facilityCode = facilityCode;
        v.serviceDate = serviceDate;
        v.status = Status.PLANNED;
        v.createdAt = now;
        v.updatedAt = now;
        return v;
    }

    public void checkIn(Channel channel, String priorityCategory, Presence presence, String language, Instant now) {
        this.status = Status.CHECKED_IN;
        this.checkInChannel = channel;
        this.priorityCategory = priorityCategory;
        this.presence = presence == null ? Presence.PHYSICAL : presence;
        this.language = language == null ? "ms" : language;
        this.openedAt = now;
        this.updatedAt = now;
    }

    /** EC-23 / API-S21: staff change the category (e.g. no card shown); the ticket and series stay (INV-6). */
    public void changeCategory(String category, Instant now) {
        this.priorityCategory = category;
        this.updatedAt = now;
    }

    /** Series and location chosen at check-in (docs/spec/02 §8.2); fixed for the visit (INV-6). */
    public void assignSeries(String seriesCode, String issuingLocation, Instant now) {
        if (this.seriesCode == null) {
            this.seriesCode = seriesCode;
            this.issuingLocation = issuingLocation;
            this.updatedAt = now;
        }
    }

    public void markSelfPaid(String hisEncounterId, Instant now) {
        this.selfPaid = true;
        this.hisEncounterId = hisEncounterId;
        this.updatedAt = now;
    }

    /** REQ-62: join a family group; fixed once set. */
    public void joinGroup(UUID groupId, Instant now) {
        if (this.groupId == null) {
            this.groupId = groupId;
            this.updatedAt = now;
        }
    }

    public void assignTicketIfAbsent(String ticket, Instant now) {
        if (this.ticketNo == null) {
            this.ticketNo = ticket;
            this.updatedAt = now;
        }
    }

    public void markInProgress(Instant now) {
        if (status == Status.CHECKED_IN) {
            status = Status.IN_PROGRESS;
            updatedAt = now;
        }
    }

    public void complete(Instant now) {
        this.status = Status.COMPLETED;
        this.closedAt = now;
        this.updatedAt = now;
    }

    public void abandon(Instant now) {
        this.status = Status.ABANDONED;
        this.closedAt = now;
        this.updatedAt = now;
    }

    public void cancel(Instant now) {
        this.status = Status.CANCELLED;
        this.closedAt = now;
        this.updatedAt = now;
    }

    public void markUrgent(Instant now) {
        this.urgent = true;
        this.updatedAt = now;
    }

    public void setPresence(Presence presence, Instant now) {
        this.presence = presence;
        this.updatedAt = now;
    }

    public void rate(short score, Instant now) {
        this.feedbackScore = score;
        this.updatedAt = now;
    }

    public boolean isOpen() {
        return status == Status.PLANNED || status == Status.CHECKED_IN || status == Status.IN_PROGRESS;
    }

    public boolean isTerminal() {
        return !isOpen();
    }

    public UUID getId() { return id; }
    public UUID getPatientId() { return patientId; }
    public String getFacilityCode() { return facilityCode; }
    public LocalDate getServiceDate() { return serviceDate; }
    public Status getStatus() { return status; }
    public Channel getCheckInChannel() { return checkInChannel; }
    public String getPriorityCategory() { return priorityCategory; }
    public boolean isUrgent() { return urgent; }
    public Presence getPresence() { return presence; }
    public String getLanguage() { return language; }
    public String getTicketNo() { return ticketNo; }
    public String getSeriesCode() { return seriesCode; }
    public String getIssuingLocation() { return issuingLocation; }
    public UUID getGroupId() { return groupId; }
    public boolean isSelfPaid() { return selfPaid; }
    public String getHisEncounterId() { return hisEncounterId; }
    public Instant getOpenedAt() { return openedAt; }
    public Instant getClosedAt() { return closedAt; }
    public Short getFeedbackScore() { return feedbackScore; }
    public Instant getCreatedAt() { return createdAt; }
}
