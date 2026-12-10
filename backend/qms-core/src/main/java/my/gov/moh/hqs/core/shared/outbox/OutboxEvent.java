package my.gov.moh.hqs.core.shared.outbox;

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
import java.util.UUID;

/** One domain event in the transactional outbox (ADR-0005). {@code seq} is the SSE event id (INV-11). */
@Entity
@Table(name = "outbox_event")
public class OutboxEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long seq;

    @Column(name = "facility_code", nullable = false)
    private String facilityCode;

    @Column(name = "event_type", nullable = false)
    private String eventType;

    @Column(name = "aggregate_type", nullable = false)
    private String aggregateType;

    @Column(name = "aggregate_id", nullable = false)
    private String aggregateId;

    @Column(name = "station_id")
    private String stationId;

    @Column(name = "service_point_id")
    private String servicePointId;

    @Column(name = "visit_id")
    private UUID visitId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> payload;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "published_at")
    private Instant publishedAt;

    protected OutboxEvent() {
    }

    public OutboxEvent(String facilityCode, String eventType, String aggregateType, String aggregateId,
                       String stationId, String servicePointId, UUID visitId, Map<String, Object> payload, Instant createdAt) {
        this.facilityCode = facilityCode;
        this.eventType = eventType;
        this.aggregateType = aggregateType;
        this.aggregateId = aggregateId;
        this.stationId = stationId;
        this.servicePointId = servicePointId;
        this.visitId = visitId;
        this.payload = payload;
        this.createdAt = createdAt;
    }

    public void markPublished(Instant at) {
        this.publishedAt = at;
    }

    public Long getSeq() { return seq; }
    public String getFacilityCode() { return facilityCode; }
    public String getEventType() { return eventType; }
    public String getAggregateType() { return aggregateType; }
    public String getAggregateId() { return aggregateId; }
    public String getStationId() { return stationId; }
    public String getServicePointId() { return servicePointId; }
    public UUID getVisitId() { return visitId; }
    public Map<String, Object> getPayload() { return payload; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getPublishedAt() { return publishedAt; }
}
