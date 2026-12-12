package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Family group (REQ-62, migration V17): visits registered together by one guardian. The group carries no patient data;
 * it only links visits so the queue keeps them adjacent and the tracker shows them together (docs/spec/02 §13).
 */
@Entity
@Table(name = "visit_group")
public class VisitGroup {

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Column(nullable = false)
    private String channel;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected VisitGroup() {
    }

    public VisitGroup(String facilityCode, LocalDate serviceDate, String channel, Instant now) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.serviceDate = serviceDate;
        this.channel = channel;
        this.createdAt = now;
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public LocalDate getServiceDate() { return serviceDate; }
    public String getChannel() { return channel; }
    public Instant getCreatedAt() { return createdAt; }
}
