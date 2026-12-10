package my.gov.moh.hqs.core.integration;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** One received or sent integration message (docs/spec/01 §2.4). Payloads carry HIS keys, never clinical text. */
@Entity
@Table(name = "integration_message")
public class IntegrationMessage {

    public interface Repository extends JpaRepository<IntegrationMessage, UUID> {
        Optional<IntegrationMessage> findByDirectionAndControlId(String direction, String controlId);

        @Query("select m from IntegrationMessage m order by m.receivedAt desc limit 1")
        Optional<IntegrationMessage> latest();

        @Query("select m.msgType, count(m) from IntegrationMessage m where m.receivedAt >= :since group by m.msgType")
        List<Object[]> countsSince(@Param("since") Instant since);

        long countByStatus(String status);
    }

    @Id
    private UUID id;
    @Column(nullable = false)
    private String direction;
    @Column(name = "msg_type", nullable = false)
    private String msgType;
    @Column(name = "control_id", nullable = false)
    private String controlId;
    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;
    @Column(nullable = false)
    private String status;
    @Column(nullable = false)
    private int retries;
    private String error;
    @Column(name = "reference_text")
    private String referenceText;
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> payload;

    protected IntegrationMessage() {
    }

    public IntegrationMessage(String direction, String msgType, String controlId, Instant receivedAt, Map<String, Object> payload, String referenceText) {
        this.id = UUID.randomUUID();
        this.direction = direction;
        this.msgType = msgType;
        this.controlId = controlId;
        this.receivedAt = receivedAt;
        this.status = "RECEIVED";
        this.payload = payload;
        this.referenceText = referenceText;
    }

    public void applied() { this.status = "APPLIED"; this.error = null; }
    public void duplicate() { this.status = "DUPLICATE"; }
    public void failed(String error) { this.status = retries >= 3 ? "DEAD_LETTER" : "FAILED"; this.retries++; this.error = error == null ? null : error.substring(0, Math.min(500, error.length())); }

    public UUID getId() { return id; }
    public String getDirection() { return direction; }
    public String getMsgType() { return msgType; }
    public String getControlId() { return controlId; }
    public Instant getReceivedAt() { return receivedAt; }
    public String getStatus() { return status; }
    public int getRetries() { return retries; }
    public String getError() { return error; }
    public String getReferenceText() { return referenceText; }
    public Map<String, Object> getPayload() { return payload; }
}
