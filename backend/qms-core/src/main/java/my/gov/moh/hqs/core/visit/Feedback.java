package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** The patient's rating after the visit (API-P11, REQ-10): one per visit, 1–5, optional short comment, no identity. */
@Entity
@Table(name = "feedback")
public class Feedback {

    @Id
    @Column(name = "visit_id")
    private UUID visitId;
    @Column(nullable = false)
    private short score;
    @Column(length = 280)
    private String comment;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Feedback() {
    }

    public Feedback(UUID visitId, int score, String comment, Instant now) {
        this.visitId = visitId;
        this.score = (short) score;
        this.comment = comment == null || comment.isBlank() ? null : comment.trim();
        this.createdAt = now;
    }

    public UUID getVisitId() { return visitId; }
    public int getScore() { return score; }
    public String getComment() { return comment; }
    public Instant getCreatedAt() { return createdAt; }
}
