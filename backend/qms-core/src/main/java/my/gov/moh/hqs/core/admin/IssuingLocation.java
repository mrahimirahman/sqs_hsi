package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;

/** A place that issues ticket numbers, e.g. the main registration hall (REQ-38, docs/spec/02 §8.1). */
@Entity
@Table(name = "issuing_location")
public class IssuingLocation {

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
    @Column(name = "name_bm", nullable = false)
    private String nameBm;
    @Column(name = "name_en", nullable = false)
    private String nameEn;
    @Column(name = "own_numbering", nullable = false)
    private boolean ownNumbering;
    @Column(nullable = false)
    private boolean active = true;
    /** Kiosks and phones at this location may open the encounter and pay through iPayment (docs/spec/13 §4). */
    @Column(name = "self_payment_enabled", nullable = false)
    private boolean selfPaymentEnabled;

    protected IssuingLocation() {
    }

    public IssuingLocation(String facilityCode, String code) {
        this.key = new Key(facilityCode, code);
    }

    public void update(String nameBm, String nameEn, boolean ownNumbering, boolean active) {
        this.nameBm = nameBm;
        this.nameEn = nameEn;
        this.ownNumbering = ownNumbering;
        this.active = active;
    }

    public String code() { return key.getCode(); }
    public Key getKey() { return key; }
    public String getNameBm() { return nameBm; }
    public String getNameEn() { return nameEn; }
    public boolean isOwnNumbering() { return ownNumbering; }
    public boolean isActive() { return active; }
    public boolean isSelfPaymentEnabled() { return selfPaymentEnabled; }
    public void setSelfPaymentEnabled(boolean v) { this.selfPaymentEnabled = v; }
}
