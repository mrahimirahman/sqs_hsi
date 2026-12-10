package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** How a patient is assigned to a series at one location; evaluated by rank, first match wins (docs/spec/02 §8.2). */
@Entity
@Table(name = "ticket_series_rule")
public class TicketSeriesRule {

    public enum Kind { CATEGORY, DEPARTMENT, REDIRECT, DEFAULT }

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "location_code", nullable = false)
    private String locationCode;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Kind kind;
    @Column(name = "series_code")
    private String seriesCode;
    @Column(name = "match_values", nullable = false)
    private String matchValues = "";
    @Column(nullable = false)
    private int rank = 100;
    @Column(name = "message_bm")
    private String messageBm;
    @Column(name = "message_en")
    private String messageEn;
    @Column(nullable = false)
    private boolean active = true;
    private String note;

    protected TicketSeriesRule() {
    }

    public TicketSeriesRule(String facilityCode, String locationCode) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.locationCode = locationCode;
    }

    public void update(String locationCode, Kind kind, String seriesCode, List<String> values, int rank, String messageBm, String messageEn,
                       boolean active, String note) {
        this.locationCode = locationCode;
        this.kind = kind;
        this.seriesCode = kind == Kind.REDIRECT ? null : seriesCode;
        this.matchValues = values == null ? "" : values.stream().map(String::trim).filter(v -> !v.isEmpty()).collect(Collectors.joining(","));
        this.rank = rank;
        this.messageBm = messageBm;
        this.messageEn = messageEn;
        this.active = active;
        this.note = note;
    }

    /** Match values, upper-cased and trimmed, for case-insensitive comparison. */
    public Set<String> valueSet() {
        if (matchValues == null || matchValues.isBlank()) {
            return Set.of();
        }
        return Arrays.stream(matchValues.split(",")).map(v -> v.trim().toUpperCase(Locale.ROOT)).filter(v -> !v.isEmpty())
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    public List<String> values() {
        if (matchValues == null || matchValues.isBlank()) {
            return List.of();
        }
        return Arrays.stream(matchValues.split(",")).map(String::trim).filter(v -> !v.isEmpty()).toList();
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public String getLocationCode() { return locationCode; }
    public Kind getKind() { return kind; }
    public String getSeriesCode() { return seriesCode; }
    public int getRank() { return rank; }
    public String getMessageBm() { return messageBm; }
    public String getMessageEn() { return messageEn; }
    public boolean isActive() { return active; }
    public String getNote() { return note; }
}
