package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalTime;

/** A place with its own queue (docs/spec/01 §2.1). */
@Entity
@Table(name = "station")
public class Station {

    public enum Type { LAB, CLINIC, BILLING, PHARMACY, REGISTRATION }

    public enum Status { OPEN, PAUSED, CLOSED }

    @Id
    private String id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "his_code")
    private String hisCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;
    @Column(name = "name_en", nullable = false)
    private String nameEn;
    @Column(name = "name_bm", nullable = false)
    private String nameBm;
    private String department;
    @Column(name = "opens_at")
    private LocalTime opensAt;
    @Column(name = "closes_at")
    private LocalTime closesAt;
    @Column(name = "waiting_capacity", nullable = false)
    private int waitingCapacity;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status = Status.OPEN;
    @Column(name = "check_in_window_min")
    private Integer checkInWindowMin;
    @Column(name = "default_service_min", nullable = false)
    private int defaultServiceMin = 8;
    @Column(name = "poster_qr_secret")
    private String posterQrSecret;
    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
    @Column(name = "location_code")
    private String locationCode;
    /** When true, call-next sees only patients whose arrival was recorded at this station (REQ-43). */
    @Column(name = "arrival_required", nullable = false)
    private boolean arrivalRequired;
    /** Queue rule 1 (V10): CALLED entries not served in time are re-queued once, then released as NO_SHOW by the sweep. */
    @Column(name = "auto_no_show_enabled", nullable = false)
    private boolean autoNoShowEnabled;
    /** Calls before the automatic rule acts; null means MAX_CALLS. */
    @Column(name = "auto_no_show_after_calls")
    private Integer autoNoShowAfterCalls;
    /** True: the first time the entry goes back to the end of the waiting list; false: released as NO_SHOW at once. */
    @Column(name = "auto_requeue_once", nullable = false)
    private boolean autoRequeueOnce = true;
    /** Queue rule 2 (V10): minutes after the appointment beyond which a check-in counts as late; null = off. */
    @Column(name = "late_arrival_min")
    private Integer lateArrivalMin;
    /** Capacity alert (API-A22): longest current wait in minutes that raises an alert; null = off. */
    @Column(name = "wait_alert_minutes")
    private Integer waitAlertMinutes;
    /** Capacity alert (API-A22): WAITING entries that raise an alert; null = off. */
    @Column(name = "queue_length_alert")
    private Integer queueLengthAlert;

    protected Station() {
    }

    public boolean isOpen() {
        return status == Status.OPEN;
    }

    public String name(String language) {
        return "en".equalsIgnoreCase(language) ? nameEn : nameBm;
    }

    public void setStatus(Status status) {
        this.status = status;
    }

    public String getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public String getHisCode() { return hisCode; }
    public Type getType() { return type; }
    public String getNameEn() { return nameEn; }
    public String getNameBm() { return nameBm; }
    public String getDepartment() { return department; }
    public LocalTime getOpensAt() { return opensAt; }
    public LocalTime getClosesAt() { return closesAt; }
    public int getWaitingCapacity() { return waitingCapacity; }
    public Status getStatus() { return status; }
    public Integer getCheckInWindowMin() { return checkInWindowMin; }
    public int getDefaultServiceMin() { return defaultServiceMin; }
    public String getPosterQrSecret() { return posterQrSecret; }
    public int getSortOrder() { return sortOrder; }
    public String getLocationCode() { return locationCode; }
    public boolean isArrivalRequired() { return arrivalRequired; }
    public void setArrivalRequired(boolean arrivalRequired) { this.arrivalRequired = arrivalRequired; }
    public void setWaitingCapacity(int waitingCapacity) { this.waitingCapacity = Math.max(0, waitingCapacity); }
    public boolean isAutoNoShowEnabled() { return autoNoShowEnabled; }
    public Integer getAutoNoShowAfterCalls() { return autoNoShowAfterCalls; }
    public boolean isAutoRequeueOnce() { return autoRequeueOnce; }
    public Integer getLateArrivalMin() { return lateArrivalMin; }

    /** Queue rules (API-A20); a null argument leaves the setting as it is. 0 clears the two numbers (MAX_CALLS / rule off). */
    public void configureQueueRules(Boolean autoNoShowEnabled, Integer autoNoShowAfterCalls, Boolean autoRequeueOnce, Integer lateArrivalMin) {
        if (autoNoShowEnabled != null) {
            this.autoNoShowEnabled = autoNoShowEnabled;
        }
        if (autoNoShowAfterCalls != null) {
            this.autoNoShowAfterCalls = autoNoShowAfterCalls == 0 ? null : autoNoShowAfterCalls;
        }
        if (autoRequeueOnce != null) {
            this.autoRequeueOnce = autoRequeueOnce;
        }
        if (lateArrivalMin != null) {
            this.lateArrivalMin = lateArrivalMin == 0 ? null : lateArrivalMin;
        }
    }
    public Integer getWaitAlertMinutes() { return waitAlertMinutes; }
    public Integer getQueueLengthAlert() { return queueLengthAlert; }
    /** Null or a value below 1 switches the threshold off. */
    public void setCapacityAlert(Integer waitAlertMinutes, Integer queueLengthAlert) {
        this.waitAlertMinutes = waitAlertMinutes == null || waitAlertMinutes < 1 ? null : waitAlertMinutes;
        this.queueLengthAlert = queueLengthAlert == null || queueLengthAlert < 1 ? null : queueLengthAlert;
    }

    /** Keys a series rule can match this station by: id, HIS code, department and names (docs/spec/02 §8.2). */
    public java.util.Set<String> matchKeys() {
        java.util.Set<String> keys = new java.util.LinkedHashSet<>();
        for (String k : new String[] {id, hisCode, department, nameEn, nameBm}) {
            if (k != null && !k.isBlank()) {
                keys.add(k.trim().toUpperCase(java.util.Locale.ROOT));
            }
        }
        return keys;
    }
}
