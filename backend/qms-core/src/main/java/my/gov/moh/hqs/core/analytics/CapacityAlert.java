package my.gov.moh.hqs.core.analytics;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

/**
 * A station capacity alert (API-A22): raised when the longest current wait or the queue length reaches the station's
 * threshold, cleared when it falls below {@link CapacityAlertService#CLEAR_RATIO} of the threshold. Active while
 * {@code clearedAt} is null; at most one active alert per station and kind.
 */
@Entity
@Table(name = "station_alert")
public class CapacityAlert {

    public enum Kind { WAIT, QUEUE_LENGTH }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;
    @Column(nullable = false)
    private int value;
    @Column(name = "peak_value", nullable = false)
    private int peakValue;
    @Column(nullable = false)
    private int threshold;
    @Column(name = "raised_at", nullable = false)
    private Instant raisedAt;
    @Column(name = "cleared_at")
    private Instant clearedAt;
    @Column(name = "cleared_value")
    private Integer clearedValue;

    protected CapacityAlert() {
    }

    public CapacityAlert(String facilityCode, String stationId, Kind kind, int value, int threshold, Instant raisedAt) {
        this.facilityCode = facilityCode;
        this.stationId = stationId;
        this.kind = kind;
        this.value = value;
        this.peakValue = value;
        this.threshold = threshold;
        this.raisedAt = raisedAt;
    }

    public boolean isActive() {
        return clearedAt == null;
    }

    void observe(int current) {
        peakValue = Math.max(peakValue, current);
    }

    void clear(int current, Instant at) {
        clearedAt = at;
        clearedValue = current;
    }

    public Long getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public String getStationId() { return stationId; }
    public Kind getKind() { return kind; }
    public int getValue() { return value; }
    public int getPeakValue() { return peakValue; }
    public int getThreshold() { return threshold; }
    public Instant getRaisedAt() { return raisedAt; }
    public Instant getClearedAt() { return clearedAt; }
    public Integer getClearedValue() { return clearedValue; }

    public interface Repository extends JpaRepository<CapacityAlert, Long> {

        @Query("select a from CapacityAlert a where a.facilityCode = :facility and a.clearedAt is null order by a.raisedAt asc")
        List<CapacityAlert> active(@Param("facility") String facility);

        @Query("select a from CapacityAlert a where a.stationId = :stationId and a.clearedAt is null order by a.raisedAt asc")
        List<CapacityAlert> activeAt(@Param("stationId") String stationId);

        @Query("select a from CapacityAlert a where a.facilityCode = :facility and a.raisedAt >= :from and a.raisedAt < :to order by a.raisedAt desc limit 500")
        List<CapacityAlert> history(@Param("facility") String facility, @Param("from") Instant from, @Param("to") Instant to);
    }
}
