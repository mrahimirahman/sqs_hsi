package my.gov.moh.hqs.core.shared.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.Map;

/** One audited command (INV-10). Never carries IC numbers, names or phone numbers (spec/08 §6). */
@Entity
@Table(name = "audit_log")
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Instant at;

    @Column(name = "actor_type", nullable = false)
    private String actorType;

    @Column(name = "actor_id")
    private String actorId;

    @Column(name = "acting_user")
    private String actingUser;

    @Column(name = "acting_location")
    private String actingLocation;

    @Column(nullable = false)
    private String action;

    @Column(name = "target_type")
    private String targetType;

    @Column(name = "target_id")
    private String targetId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "before_state")
    private Map<String, Object> before;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "after_state")
    private Map<String, Object> after;

    @Column(name = "request_id")
    private String requestId;

    protected AuditLog() {
    }

    public AuditLog(Instant at, String actorType, String actorId, String actingUser, String actingLocation, String action,
                    String targetType, String targetId, Map<String, Object> before, Map<String, Object> after, String requestId) {
        this.at = at;
        this.actorType = actorType;
        this.actorId = actorId;
        this.actingUser = actingUser;
        this.actingLocation = actingLocation;
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.before = before;
        this.after = after;
        this.requestId = requestId;
    }

    public Long getId() { return id; }
    public Instant getAt() { return at; }
    public String getActorType() { return actorType; }
    public String getActorId() { return actorId; }
    public String getActingUser() { return actingUser; }
    public String getActingLocation() { return actingLocation; }
    public String getAction() { return action; }
    public String getTargetType() { return targetType; }
    public String getTargetId() { return targetId; }
    public Map<String, Object> getBefore() { return before; }
    public Map<String, Object> getAfter() { return after; }
    public String getRequestId() { return requestId; }
}
