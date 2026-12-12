package my.gov.moh.hqs.core.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * A browser's Web Push subscription kept against the patient for appointment reminders (API-P17, V12). Registered
 * from the tracker with the visit token; the patient id never leaves qms-core. One browser may serve several patients.
 */
@Entity
@Table(name = "patient_push_subscription")
public class PatientPushSubscription {

    @Id
    private UUID id;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Column(nullable = false)
    private String endpoint;
    @Column(nullable = false)
    private String p256dh;
    @Column(nullable = false)
    private String auth;
    @Column(nullable = false)
    private String language = "ms";
    @Column(name = "user_agent")
    private String userAgent;
    @Column(nullable = false)
    private int failures;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "last_used_at")
    private Instant lastUsedAt;

    protected PatientPushSubscription() {
    }

    public PatientPushSubscription(UUID patientId, String endpoint, String p256dh, String auth, String language, String userAgent, Instant now) {
        this.id = UUID.randomUUID();
        this.patientId = patientId;
        this.endpoint = endpoint;
        this.p256dh = p256dh;
        this.auth = auth;
        this.language = language == null || language.isBlank() ? "ms" : language;
        this.userAgent = userAgent == null ? null : userAgent.substring(0, Math.min(200, userAgent.length()));
        this.createdAt = now;
    }

    /** Registered again from a later visit: keys may have rotated; counts as use for retention. */
    public void refresh(String p256dh, String auth, String language, Instant now) {
        this.p256dh = p256dh;
        this.auth = auth;
        if (language != null && !language.isBlank()) {
            this.language = language;
        }
        this.failures = 0;
        this.lastUsedAt = now;
    }

    public void succeeded(Instant now) {
        this.lastUsedAt = now;
        this.failures = 0;
    }

    public void failed() {
        this.failures++;
    }

    public UUID getId() { return id; }
    public UUID getPatientId() { return patientId; }
    public String getEndpoint() { return endpoint; }
    public String getP256dh() { return p256dh; }
    public String getAuth() { return auth; }
    public String getLanguage() { return language; }
    public String getUserAgent() { return userAgent; }
    public int getFailures() { return failures; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getLastUsedAt() { return lastUsedAt; }
}
