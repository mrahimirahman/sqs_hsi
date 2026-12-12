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
import java.util.UUID;

/** A room or counter within a station that serves one patient at a time. */
@Entity
@Table(name = "service_point")
public class ServicePoint {

    public enum Kind { ROOM, COUNTER }

    public enum Status { OPEN, CLOSED }

    @Id
    private String id;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Column(nullable = false)
    private String label;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.OPEN;
    @Column(name = "implicit_serve_start", nullable = false)
    private boolean implicitServeStart = true;
    @Column(name = "current_staff_id")
    private String currentStaffId;
    @Column(name = "current_entry_id")
    private UUID currentEntryId;
    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
    @Column(name = "series_codes", nullable = false)
    private String seriesCodes = "";
    /** Room on break ("Rehat", API-S23): set while paused; call-next answers 409 SERVICE_POINT_PAUSED. */
    @Column(name = "paused_at")
    private Instant pausedAt;
    @Column(name = "paused_by")
    private String pausedBy;
    @Column(name = "pause_reason")
    private String pauseReason;

    protected ServicePoint() {
    }

    public void occupy(UUID entryId, String staffId) {
        this.currentEntryId = entryId;
        this.currentStaffId = staffId;
    }

    public void release() {
        this.currentEntryId = null;
    }

    /** Series this point calls (REQ-38, docs/spec/02 §8.4); empty means any series. */
    public List<String> seriesList() {
        if (seriesCodes == null || seriesCodes.isBlank()) {
            return List.of();
        }
        return Arrays.stream(seriesCodes.split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    public boolean serves(String seriesCode) {
        List<String> l = seriesList();
        return l.isEmpty() || l.contains(seriesCode);
    }

    public void configure(String label, Status status, List<String> series, Boolean implicitServeStart) {
        if (label != null && !label.isBlank()) {
            this.label = label;
        }
        if (status != null) {
            this.status = status;
        }
        if (series != null) {
            this.seriesCodes = String.join(",", series.stream().map(String::trim).filter(s -> !s.isEmpty()).toList());
        }
        if (implicitServeStart != null) {
            this.implicitServeStart = implicitServeStart;
        }
    }

    /** Starts a break; returns false when the point was already paused (the first pause time is kept). */
    public boolean pause(String staffId, String reason, Instant at) {
        if (pausedAt != null) {
            return false;
        }
        this.pausedAt = at;
        this.pausedBy = staffId;
        this.pauseReason = reason == null || reason.isBlank() ? null : reason.trim();
        return true;
    }

    /** Ends the break; returns false when the point was not paused. */
    public boolean resume() {
        if (pausedAt == null) {
            return false;
        }
        this.pausedAt = null;
        this.pausedBy = null;
        this.pauseReason = null;
        return true;
    }

    public boolean isPaused() {
        return pausedAt != null;
    }

    public boolean isBusy() {
        return currentEntryId != null;
    }

    public String getId() { return id; }
    public String getStationId() { return stationId; }
    public String getLabel() { return label; }
    public Kind getKind() { return kind; }
    public Status getStatus() { return status; }
    public boolean isImplicitServeStart() { return implicitServeStart; }
    public String getCurrentStaffId() { return currentStaffId; }
    public UUID getCurrentEntryId() { return currentEntryId; }
    public int getSortOrder() { return sortOrder; }
    public Instant getPausedAt() { return pausedAt; }
    public String getPausedBy() { return pausedBy; }
    public String getPauseReason() { return pauseReason; }
}
