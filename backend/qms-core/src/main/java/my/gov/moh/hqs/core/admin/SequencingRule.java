package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** A journey engine rule (docs/spec/03 §3). {@code config} is the JSON shown there. */
@Entity
@Table(name = "sequencing_rule")
public class SequencingRule {

    public enum Type { DEPENDENCY, LAST, CONDITIONAL, LOAD_BALANCE, VIRTUAL_QUEUE, FIRST }

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> config;
    @Column(nullable = false)
    private int priority;
    @Column(nullable = false)
    private boolean active = true;
    private String note;

    protected SequencingRule() {
    }

    /** Admin change (API-A03): activation, priority, config and note. Type stays fixed. */
    public void update(Boolean active, Integer priority, Map<String, Object> config, String note) {
        if (active != null) {
            this.active = active;
        }
        if (priority != null) {
            this.priority = priority;
        }
        if (config != null) {
            this.config = config;
        }
        if (note != null) {
            this.note = note;
        }
    }

    public String string(String key) {
        Object v = config.get(key);
        return v == null ? null : v.toString();
    }

    @SuppressWarnings("unchecked")
    public List<String> list(String key) {
        Object v = config.get(key);
        if (v instanceof List<?> l) {
            return (List<String>) l;
        }
        return v == null ? List.of() : List.of(v.toString());
    }

    public boolean bool(String key, boolean dflt) {
        Object v = config.get(key);
        return v instanceof Boolean b ? b : dflt;
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public Type getType() { return type; }
    public Map<String, Object> getConfig() { return config; }
    public int getPriority() { return priority; }
    public boolean isActive() { return active; }
    public String getNote() { return note; }
}
