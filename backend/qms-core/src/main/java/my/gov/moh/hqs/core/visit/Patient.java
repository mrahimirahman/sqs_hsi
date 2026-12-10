package my.gov.moh.hqs.core.visit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** A patient as the HIS knows them (MSG-01). Raw IC is never stored; name and phone are encrypted (REQ-37). */
@Entity
@Table(name = "patient")
public class Patient {

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(nullable = false)
    private String mrn;
    @Column(name = "ic_hash")
    private String icHash;
    @Column(name = "name_enc")
    private String nameEnc;
    private LocalDate dob;
    @Column(length = 1)
    private String sex;
    @Column(name = "phone_enc")
    private String phoneEnc;
    @Column(length = 3)
    private String nationality;
    @Column(name = "priority_flags", nullable = false)
    private String priorityFlags = "";
    @Column(name = "source_message_id")
    private String sourceMessageId;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Patient() {
    }

    public Patient(String facilityCode, String mrn, Instant now) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.mrn = mrn;
        this.updatedAt = now;
    }

    public void update(String icHash, String nameEnc, LocalDate dob, String sex, String phoneEnc, Set<String> flags, String sourceMessageId, Instant now) {
        this.icHash = icHash;
        this.nameEnc = nameEnc;
        this.dob = dob;
        this.sex = sex;
        this.phoneEnc = phoneEnc;
        this.priorityFlags = flags == null ? "" : String.join(",", flags);
        this.sourceMessageId = sourceMessageId;
        this.updatedAt = now;
    }

    public Set<String> flags() {
        if (priorityFlags == null || priorityFlags.isBlank()) {
            return new LinkedHashSet<>();
        }
        return Arrays.stream(priorityFlags.split(",")).map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toCollection(LinkedHashSet::new));
    }

    public Integer ageOn(LocalDate date) {
        return dob == null ? null : Period.between(dob, date).getYears();
    }

    /** First letter of each word, as on the self check-in screen (spec/08 §4). */
    public static String mask(String name) {
        if (name == null || name.isBlank()) {
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for (String w : name.trim().split("\\s+")) {
            if (!sb.isEmpty()) {
                sb.append(' ');
            }
            sb.append(w.charAt(0)).append("*".repeat(Math.max(1, w.length() - 1)));
        }
        return sb.toString();
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public String getMrn() { return mrn; }
    public String getNationality() { return nationality; }

    public void setNationality(String nationality) {
        if (nationality != null && !nationality.isBlank()) {
            this.nationality = nationality.trim().toUpperCase();
        }
    }
    public String getIcHash() { return icHash; }
    public String getNameEnc() { return nameEnc; }
    public LocalDate getDob() { return dob; }
    public String getSex() { return sex; }
    public String getPhoneEnc() { return phoneEnc; }
    public Instant getUpdatedAt() { return updatedAt; }
}
