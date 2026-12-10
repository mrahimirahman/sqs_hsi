package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.Objects;

/**
 * A priority category and the rule that derives it (REQ-18, docs/spec/02 §8.5). The weight orders clinic and pharmacy queues;
 * which ticket series the category gets at registration is decided by TicketSeriesRule, not here (ADR-0018).
 */
@Entity
@Table(name = "priority_category")
public class PriorityCategory {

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
    @Column(nullable = false)
    private BigDecimal weight;
    @Column(nullable = false)
    private String source;
    @Column(name = "min_age")
    private Integer minAge;
    @Column(nullable = false)
    private boolean active = true;
    @Column(nullable = false)
    private int rank = 100;
    @Column(name = "citizen_only", nullable = false)
    private boolean citizenOnly;
    @Column(name = "his_flag")
    private String hisFlag;
    @Column(nullable = false)
    private boolean declarable;
    @Column(name = "requires_proof", nullable = false)
    private boolean requiresProof;
    @Column(name = "label_bm")
    private String labelBm;
    @Column(name = "label_en")
    private String labelEn;

    protected PriorityCategory() {
    }

    public PriorityCategory(String facilityCode, String code) {
        this.key = new Key(facilityCode, code);
    }

    public void update(BigDecimal weight, String source, Integer minAge, boolean citizenOnly, String hisFlag, boolean declarable,
                       boolean requiresProof, int rank, String labelBm, String labelEn, boolean active) {
        this.weight = weight;
        this.source = source;
        this.minAge = minAge;
        this.citizenOnly = citizenOnly;
        this.hisFlag = hisFlag == null || hisFlag.isBlank() ? null : hisFlag.trim();
        this.declarable = declarable;
        this.requiresProof = requiresProof;
        this.rank = rank;
        this.labelBm = labelBm;
        this.labelEn = labelEn;
        this.active = active;
    }

    public String label(String language) {
        String l = "en".equalsIgnoreCase(language) ? labelEn : labelBm;
        return l == null ? code() : l;
    }

    public String code() {
        return key.getCode();
    }

    public Key getKey() { return key; }
    public BigDecimal getWeight() { return weight; }
    public String getSource() { return source; }
    public Integer getMinAge() { return minAge; }
    public boolean isActive() { return active; }
    public int getRank() { return rank; }
    public boolean isCitizenOnly() { return citizenOnly; }
    public String getHisFlag() { return hisFlag; }
    public boolean isDeclarable() { return declarable; }
    public boolean isRequiresProof() { return requiresProof; }
    public String getLabelBm() { return labelBm; }
    public String getLabelEn() { return labelEn; }
}
