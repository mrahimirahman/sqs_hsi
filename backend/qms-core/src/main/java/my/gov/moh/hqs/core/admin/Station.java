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
