package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/** A kiosk, TV, door display or edge node with its own key (docs/spec/08 §2). */
@Entity
@Table(name = "device")
public class Device {

    public enum Kind { KIOSK, TV, DOOR, EDGE }

    @Id
    private String id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;
    @Column(nullable = false)
    private String label;
    @Column(name = "station_ids")
    private String stationIds;
    @Column(name = "service_point_id")
    private String servicePointId;
    @Column(name = "api_key_hash", nullable = false)
    private String apiKeyHash;
    @Column(name = "allowed_ip")
    private String allowedIp;
    @Column(name = "last_seen_at")
    private Instant lastSeenAt;
    @Column(nullable = false)
    private String status = "ACTIVE";
    @Column(name = "location_code")
    private String locationCode;

    protected Device() {
    }

    public List<String> stationIdList() {
        if (stationIds == null || stationIds.isBlank()) {
            return List.of();
        }
        return Arrays.stream(stationIds.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    public void seen(Instant at) {
        this.lastSeenAt = at;
    }

    public boolean isActive() {
        return "ACTIVE".equals(status);
    }

    public String getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public Kind getKind() { return kind; }
    public String getLabel() { return label; }
    public String getServicePointId() { return servicePointId; }
    public String getApiKeyHash() { return apiKeyHash; }
    public String getAllowedIp() { return allowedIp; }
    public Instant getLastSeenAt() { return lastSeenAt; }
    public String getStatus() { return status; }
    public String getLocationCode() { return locationCode; }
}
