package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/** A kiosk, TV, door display or edge node with its own key (docs/spec/08 §2). */
@Entity
@Table(name = "device")
public class Device {

    public enum Kind { KIOSK, TV, DOOR, EDGE }

    public static final Duration ONLINE_WINDOW = Duration.ofSeconds(90);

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
    @Column(length = 40)
    private String version;
    @Column(name = "online_since")
    private Instant onlineSince;
    @Column(name = "heartbeat_at")
    private Instant heartbeatAt;
    @Column(name = "last_errors", length = 1000)
    private String lastErrors;
    @Column(name = "created_at")
    private Instant createdAt;
    @Column(name = "updated_at")
    private Instant updatedAt;

    protected Device() {
    }

    public Device(String id, String facilityCode, Kind kind, String label, String apiKeyHash, Instant now) {
        this.id = id;
        this.facilityCode = facilityCode;
        this.kind = kind;
        this.label = label;
        this.apiKeyHash = apiKeyHash;
        this.createdAt = now;
        this.updatedAt = now;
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

    /** Online = active and a heartbeat (API-D09) or any authenticated call within {@link #ONLINE_WINDOW}. */
    public boolean isOnline(Instant now) {
        Instant last = heartbeatAt != null && (lastSeenAt == null || heartbeatAt.isAfter(lastSeenAt)) ? heartbeatAt : lastSeenAt;
        return isActive() && last != null && Duration.between(last, now).compareTo(ONLINE_WINDOW) <= 0;
    }

    /** API-D09: what the device reports about itself every minute. */
    public void heartbeat(String version, Instant onlineSince, List<String> errors, Instant now) {
        if (version != null && !version.isBlank()) {
            this.version = version.length() > 40 ? version.substring(0, 40) : version;
        }
        if (onlineSince != null) {
            this.onlineSince = onlineSince;
        }
        String joined = errors == null || errors.isEmpty() ? null : String.join("; ", errors);
        this.lastErrors = joined == null ? null : joined.length() > 1000 ? joined.substring(0, 1000) : joined;
        this.heartbeatAt = now;
        this.lastSeenAt = now;
        this.updatedAt = now;
    }

    public void rotateKey(String apiKeyHash, Instant now) {
        this.apiKeyHash = apiKeyHash;
        this.updatedAt = now;
    }

    public void touch(Instant now) { this.updatedAt = now; }
    public void setLabel(String label) { this.label = label; }
    public void setStationIds(String stationIds) { this.stationIds = stationIds; }
    public void setServicePointId(String servicePointId) { this.servicePointId = servicePointId; }
    public void setLocationCode(String locationCode) { this.locationCode = locationCode; }
    public void setAllowedIp(String allowedIp) { this.allowedIp = allowedIp; }
    public void setStatus(String status) { this.status = status; }
    public String getVersion() { return version; }
    public Instant getOnlineSince() { return onlineSince; }
    public Instant getHeartbeatAt() { return heartbeatAt; }
    public String getLastErrors() { return lastErrors; }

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
