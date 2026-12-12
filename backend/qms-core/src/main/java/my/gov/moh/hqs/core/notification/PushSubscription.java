package my.gov.moh.hqs.core.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** A browser's Web Push subscription for one visit (API-P07, REQ-36): endpoint and keys as the browser hands them out. */
@Entity
@Table(name = "push_subscription")
public class PushSubscription {

    @Id
    private UUID id;
    @Column(name = "visit_id", nullable = false)
    private UUID visitId;
    @Column(nullable = false)
    private String endpoint;
    @Column(nullable = false)
    private String p256dh;
    @Column(nullable = false)
    private String auth;
    @Column(nullable = false)
    private String language = "ms";
    @Column(name = "tracker_url", nullable = false)
    private String trackerUrl;
    @Column(name = "user_agent")
    private String userAgent;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "last_success_at")
    private Instant lastSuccessAt;
    @Column(nullable = false)
    private int failures;
    /** Set when a companion link registered this browser (V14); removed with the link. */
    @Column(name = "companion_token_id")
    private UUID companionTokenId;

    protected PushSubscription() {
    }

    public PushSubscription(UUID visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl, String userAgent, Instant now) {
        this.id = UUID.randomUUID();
        this.visitId = visitId;
        this.endpoint = endpoint;
        this.p256dh = p256dh;
        this.auth = auth;
        this.language = language == null || language.isBlank() ? "ms" : language;
        this.trackerUrl = trackerUrl;
        this.userAgent = userAgent == null ? null : userAgent.substring(0, Math.min(200, userAgent.length()));
        this.createdAt = now;
    }

    /** The same browser subscribed again (keys rotate): keep the row, refresh the keys. */
    public void refresh(String p256dh, String auth, String language, String trackerUrl) {
        this.p256dh = p256dh;
        this.auth = auth;
        if (language != null && !language.isBlank()) {
            this.language = language;
        }
        this.trackerUrl = trackerUrl;
        this.failures = 0;
    }

    public void succeeded(Instant now) {
        this.lastSuccessAt = now;
        this.failures = 0;
    }

    public void failed() {
        this.failures++;
    }

    public UUID getId() { return id; }
    public UUID getVisitId() { return visitId; }
    public String getEndpoint() { return endpoint; }
    public String getP256dh() { return p256dh; }
    public String getAuth() { return auth; }
    public String getLanguage() { return language; }
    public String getTrackerUrl() { return trackerUrl; }
    public String getUserAgent() { return userAgent; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getLastSuccessAt() { return lastSuccessAt; }
    public int getFailures() { return failures; }
    public UUID getCompanionTokenId() { return companionTokenId; }
    public boolean isCompanion() { return companionTokenId != null; }

    /** Which companion link this browser follows the visit with; null for the patient's own phone. */
    public void setCompanionTokenId(UUID companionTokenId) { this.companionTokenId = companionTokenId; }
}
