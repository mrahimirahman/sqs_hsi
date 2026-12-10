package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;

/**
 * A lettered number range issued at one location and served by the counters that list it, e.g. HSI's
 * "Pangkal 2 · Kaunter 5–7" (REQ-38, ADR-0018, docs/spec/02 §8.1).
 */
@Entity
@Table(name = "ticket_series")
public class TicketSeries {

    public enum Ordering { WEIGHTED, FIFO }

    @Embeddable
    public static class Key implements Serializable {
        @Column(name = "facility_code")
        private String facilityCode;
        @Column(name = "code")
        private String code;

        protected Key() {
        }

        public Key(String facilityCode, String code) {
            this.facilityCode = facilityCode;
            this.code = code;
        }

        public String getFacilityCode() { return facilityCode; }
        public String getCode() { return code; }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && k.facilityCode.equals(facilityCode) && k.code.equals(code);
        }

        @Override
        public int hashCode() {
            return Objects.hash(facilityCode, code);
        }
    }

    @EmbeddedId
    private Key key;
    @Column(name = "location_code", nullable = false)
    private String locationCode;
    @Column(name = "name_bm", nullable = false)
    private String nameBm;
    @Column(name = "name_en", nullable = false)
    private String nameEn;
    @Column(name = "counters_bm")
    private String countersBm;
    @Column(name = "counters_en")
    private String countersEn;
    @Column(nullable = false)
    private int digits = 4;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Ordering ordering = Ordering.WEIGHTED;
    @Column(nullable = false)
    private boolean active = true;
    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    protected TicketSeries() {
    }

    public TicketSeries(String facilityCode, String code) {
        this.key = new Key(facilityCode, code);
    }

    /** A series used when a facility has no series configured: letter A, four digits. */
    public static TicketSeries fallback(String facilityCode) {
        TicketSeries s = new TicketSeries(facilityCode, "A");
        s.locationCode = "";
        s.nameBm = "Giliran";
        s.nameEn = "Queue";
        return s;
    }

    public void update(String locationCode, String nameBm, String nameEn, String countersBm, String countersEn, int digits,
                       Ordering ordering, boolean active, int sortOrder) {
        this.locationCode = locationCode;
        this.nameBm = nameBm;
        this.nameEn = nameEn;
        this.countersBm = countersBm;
        this.countersEn = countersEn;
        this.digits = digits;
        this.ordering = ordering;
        this.active = active;
        this.sortOrder = sortOrder;
    }

    public String code() { return key.getCode(); }
    public Key getKey() { return key; }
    public String getLocationCode() { return locationCode; }
    public String getNameBm() { return nameBm; }
    public String getNameEn() { return nameEn; }
    public String getCountersBm() { return countersBm; }
    public String getCountersEn() { return countersEn; }
    public int getDigits() { return digits; }
    public Ordering getOrdering() { return ordering; }
    public boolean isActive() { return active; }
    public int getSortOrder() { return sortOrder; }
}
