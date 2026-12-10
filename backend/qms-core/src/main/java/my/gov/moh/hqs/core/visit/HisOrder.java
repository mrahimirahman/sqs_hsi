package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** A lab order, prescription or charge from the HIS (MSG-04..08) that drives journey steps. */
@Entity
@Table(name = "his_order")
public class HisOrder {

    public enum Kind { LAB, PRESCRIPTION, CHARGE }

    @Id
    private UUID id;
    @Column(name = "his_order_id", nullable = false)
    private String hisOrderId;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;
    @Column(name = "station_id")
    private String stationId;
    @Column(name = "items_count", nullable = false)
    private int itemsCount;
    @Column(nullable = false)
    private String status = "ACTIVE";
    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Column(name = "source_message_id")
    private String sourceMessageId;
    @Column(name = "source_occurred_at")
    private Instant sourceOccurredAt;

    protected HisOrder() {
    }

    public HisOrder(String hisOrderId, UUID patientId, Kind kind, String stationId, int itemsCount, Instant issuedAt, LocalDate serviceDate, String sourceMessageId, Instant occurredAt) {
        this.id = UUID.randomUUID();
        this.hisOrderId = hisOrderId;
        this.patientId = patientId;
        this.kind = kind;
        this.stationId = stationId;
        this.itemsCount = itemsCount;
        this.issuedAt = issuedAt;
        this.serviceDate = serviceDate;
        this.sourceMessageId = sourceMessageId;
        this.sourceOccurredAt = occurredAt;
    }

    public void merge(int itemsCount, String sourceMessageId, Instant occurredAt) {
        this.itemsCount = itemsCount;
        this.sourceMessageId = sourceMessageId;
        this.sourceOccurredAt = occurredAt;
        this.status = "ACTIVE";
    }

    public void cancel() {
        this.status = "CANCELLED";
    }

    public boolean isActive() {
        return "ACTIVE".equals(status);
    }

    public UUID getId() { return id; }
    public String getHisOrderId() { return hisOrderId; }
    public UUID getPatientId() { return patientId; }
    public Kind getKind() { return kind; }
    public String getStationId() { return stationId; }
    public int getItemsCount() { return itemsCount; }
    public String getStatus() { return status; }
    public Instant getIssuedAt() { return issuedAt; }
    public LocalDate getServiceDate() { return serviceDate; }
}
