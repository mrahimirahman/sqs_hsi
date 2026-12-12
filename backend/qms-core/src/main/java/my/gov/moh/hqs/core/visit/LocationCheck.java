package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * One phone check-in attempt by location (API-P18, V13). Holds the outcome, a coarse distance band and the reported
 * accuracy only: never the latitude or longitude (docs/spec/08 §5 minimisation). A VERIFIED row on a visit is what
 * "location verified" means for that check-in; a check-in without one is location-unverified (docs/spec/08 §4).
 */
@Entity
@Table(name = "location_check")
public class LocationCheck {

    public interface Repository extends JpaRepository<LocationCheck, UUID> {
        List<LocationCheck> findByVisitIdOrderByCreatedAtAsc(UUID visitId);
    }

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "visit_id")
    private UUID visitId;
    @Column(name = "appointment_id")
    private UUID appointmentId;
    @Column(nullable = false)
    private String outcome;
    @Column(name = "distance_bucket")
    private String distanceBucket;
    @Column(name = "accuracy_m")
    private Integer accuracyM;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected LocationCheck() {
    }

    public LocationCheck(String facilityCode, UUID visitId, UUID appointmentId, String outcome, String distanceBucket, Integer accuracyM, Instant now) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.visitId = visitId;
        this.appointmentId = appointmentId;
        this.outcome = outcome;
        this.distanceBucket = distanceBucket;
        this.accuracyM = accuracyM;
        this.createdAt = now;
    }

    /** The visit created by the check-in this attempt verified (no PLANNED visit existed before). */
    public LocationCheck attach(UUID visitId) {
        this.visitId = visitId;
        return this;
    }

    public UUID getId() { return id; }
    public UUID getVisitId() { return visitId; }
    public UUID getAppointmentId() { return appointmentId; }
    public String getOutcome() { return outcome; }
    public String getDistanceBucket() { return distanceBucket; }
    public Integer getAccuracyM() { return accuracyM; }
    public Instant getCreatedAt() { return createdAt; }
}
