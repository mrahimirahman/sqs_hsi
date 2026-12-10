package my.gov.moh.hqs.core.visit;

/** What a staff or patient screen may see of a patient (docs/spec/08 §5). Staff views carry {@code name}; patient-facing ones only {@code maskedName}. */
public record PatientRef(String name, String maskedName, Integer age, String sex, String mrn) {

    public PatientRef masked() {
        return new PatientRef(null, maskedName, age, sex, null);
    }
}
