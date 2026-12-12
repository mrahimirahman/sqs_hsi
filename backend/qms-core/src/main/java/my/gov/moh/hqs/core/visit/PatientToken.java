package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * An opaque capability token for a visit or appointment, stored hashed (ADR-0008, docs/spec/08 §3). Scope COMPANION
 * (V14) is a read-only link to a visit for a family member: tracker and stream, and Web Push on their own phone.
 */
@Entity
@Table(name = "patient_token")
public class PatientToken {

    public enum Scope { VISIT, APPOINTMENT, COMPANION }

    @Id
    @Column(name = "token_hash")
    private String tokenHash;
    /** Public id (V14): lets the patient list and revoke a companion link without its hash. */
    @Column(name = "id")
    private UUID id;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Scope scope;
    @Column(name = "visit_id")
    private UUID visitId;
    @Column(name = "appointment_id")
    private UUID appointmentId;
    @Column(name = "issued_via", nullable = false)
    private String issuedVia;
    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;
    @Column(nullable = false)
    private boolean revoked;
    @Column(name = "revoked_at")
    private Instant revokedAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected PatientToken() {
    }

    public PatientToken(String tokenHash, Scope scope, UUID visitId, UUID appointmentId, String issuedVia, Instant expiresAt, Instant now) {
        this.tokenHash = tokenHash;
        this.id = UUID.randomUUID();
        this.scope = scope;
        this.visitId = visitId;
        this.appointmentId = appointmentId;
        this.issuedVia = issuedVia;
        this.expiresAt = expiresAt;
        this.createdAt = now;
    }

    public boolean isValid(Instant now) {
        return !revoked && now.isBefore(expiresAt);
    }

    public void revoke() {
        revoke(Instant.now());
    }

    public void revoke(Instant now) {
        if (!revoked) {
            this.revoked = true;
            this.revokedAt = now;
        }
    }

    public boolean isCompanion() {
        return scope == Scope.COMPANION;
    }

    public String getTokenHash() { return tokenHash; }
    public UUID getId() { return id; }
    public Instant getRevokedAt() { return revokedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Scope getScope() { return scope; }
    public UUID getVisitId() { return visitId; }
    public UUID getAppointmentId() { return appointmentId; }
    public String getIssuedVia() { return issuedVia; }
    public Instant getExpiresAt() { return expiresAt; }
    public boolean isRevoked() { return revoked; }
}
