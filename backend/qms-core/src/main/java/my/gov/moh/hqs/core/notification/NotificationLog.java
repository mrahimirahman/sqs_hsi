package my.gov.moh.hqs.core.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * One delivery attempt (docs/spec/07 §6): kind (FIVE_LEFT, CALLED, RECALLED, VISIT_DONE, APPOINTMENT_REMINDER), channel (PUSH, SMS,
 * LOG), status (SENT, FAILED, GONE, SUPPRESSED) and a short detail. Visit id and ticket only, never a name or phone.
 */
@Entity
@Table(name = "notification")
public class NotificationLog {

    @Id
    private UUID id;
    @Column(name = "visit_id")
    private UUID visitId;
    /** Set instead of the visit for an APPOINTMENT_REMINDER (V12). */
    @Column(name = "reminder_id")
    private UUID reminderId;
    @Column(nullable = false)
    private String kind;
    @Column(nullable = false)
    private String channel;
    @Column(nullable = false)
    private String status;
    @Column(name = "subscription_id")
    private UUID subscriptionId;
    @Column(length = 300)
    private String detail;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected NotificationLog() {
    }

    public NotificationLog(UUID visitId, String kind, String channel, String status, UUID subscriptionId, String detail, Instant now) {
        this.id = UUID.randomUUID();
        this.visitId = visitId;
        this.kind = kind;
        this.channel = channel;
        this.status = status;
        this.subscriptionId = subscriptionId;
        this.detail = detail == null ? null : detail.substring(0, Math.min(300, detail.length()));
        this.createdAt = now;
    }

    public NotificationLog forReminder(UUID reminderId) {
        this.reminderId = reminderId;
        return this;
    }

    public UUID getId() { return id; }
    public UUID getVisitId() { return visitId; }
    public UUID getReminderId() { return reminderId; }
    public String getKind() { return kind; }
    public String getChannel() { return channel; }
    public String getStatus() { return status; }
    public UUID getSubscriptionId() { return subscriptionId; }
    public String getDetail() { return detail; }
    public Instant getCreatedAt() { return createdAt; }
}
