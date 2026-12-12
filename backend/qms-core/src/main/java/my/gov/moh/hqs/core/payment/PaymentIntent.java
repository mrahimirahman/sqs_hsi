package my.gov.moh.hqs.core.payment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/** One self-check-in attempt and its payment (docs/spec/13 §6). */
@Entity
@Table(name = "payment_intent")
public class PaymentIntent {

    public enum State { CREATED, NOT_REQUIRED, PENDING, PAID, RECORDED, RECORD_FAILED, FAILED, CANCELLED, EXPIRED }

    @Id
    private UUID id;
    @Column(name = "facility_code", nullable = false)
    private String facilityCode;
    @Column(name = "patient_id", nullable = false)
    private UUID patientId;
    @Column(name = "service_date", nullable = false)
    private LocalDate serviceDate;
    @Column(name = "location_code", nullable = false)
    private String locationCode;
    @Column(nullable = false)
    private String language = "ms";
    @Column(nullable = false)
    private String channel;
    @Column(name = "device_id")
    private String deviceId;
    @Column(name = "declared_categories")
    private String declaredCategories;
    @Column(name = "his_appt_id")
    private String hisApptId;
    @Column(name = "his_encounter_id")
    private String hisEncounterId;
    @Column(name = "his_bill_id")
    private String hisBillId;
    @Column(name = "payment_category")
    private String paymentCategory;
    @Column(nullable = false)
    private BigDecimal amount = BigDecimal.ZERO;
    @Column(nullable = false)
    private String currency = "MYR";
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private State state = State.CREATED;
    @Column(name = "gateway_ref")
    private String gatewayRef;
    @Column(name = "pay_url")
    private String payUrl;
    @Column(name = "receipt_no")
    private String receiptNo;
    @Column(name = "visit_id")
    private UUID visitId;
    /** REQ-62: the family member's visit whose group this visit joins once the number is issued. */
    @Column(name = "group_visit_id")
    private UUID groupVisitId;
    @Column(nullable = false)
    private int attempts;
    @Column(name = "last_error")
    private String lastError;
    @Column(name = "paid_at")
    private Instant paidAt;
    @Column(name = "expires_at")
    private Instant expiresAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected PaymentIntent() {
    }

    public PaymentIntent(String facilityCode, UUID patientId, LocalDate serviceDate, String locationCode, String language, String channel,
                         String deviceId, Set<String> declared, String hisApptId, HisApiClient.OpenEncounter enc, Instant now) {
        this.id = UUID.randomUUID();
        this.facilityCode = facilityCode;
        this.patientId = patientId;
        this.serviceDate = serviceDate;
        this.locationCode = locationCode;
        this.language = language == null ? "ms" : language;
        this.channel = channel;
        this.deviceId = deviceId;
        this.declaredCategories = declared == null || declared.isEmpty() ? null : String.join(",", declared);
        this.hisApptId = hisApptId;
        this.hisEncounterId = enc.encounterId();
        this.hisBillId = enc.billId();
        this.paymentCategory = enc.paymentCategory();
        this.amount = enc.amountDue() == null ? BigDecimal.ZERO : enc.amountDue();
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void notRequired(Instant now) { state = State.NOT_REQUIRED; updatedAt = now; }
    public void pending(String gatewayRef, String payUrl, Instant expiresAt, Instant now) {
        this.gatewayRef = gatewayRef; this.payUrl = payUrl; this.expiresAt = expiresAt; state = State.PENDING; updatedAt = now;
    }
    public void paid(Instant paidAt, Instant now) { this.paidAt = paidAt; state = State.PAID; updatedAt = now; }
    public void recorded(String receiptNo, Instant now) { this.receiptNo = receiptNo; state = State.RECORDED; lastError = null; updatedAt = now; }
    public void recordFailed(String error, Instant now) { attempts++; lastError = error; state = State.RECORD_FAILED; updatedAt = now; }
    public void fail(State failure, Instant now) { state = failure; updatedAt = now; }
    public void attachVisit(UUID visitId, Instant now) { this.visitId = visitId; updatedAt = now; }
    public void linkGroup(UUID groupVisitId) { this.groupVisitId = groupVisitId; }
    public UUID getGroupVisitId() { return groupVisitId; }

    /** Still waiting for the patient to pay. */
    public boolean isPending() { return state == State.PENDING; }
    /** A number can be issued: fee zero, or paid (even when the HIS record is still being retried, docs/spec/13 §6). */
    public boolean yieldsNumber() { return state == State.NOT_REQUIRED || state == State.PAID || state == State.RECORDED || state == State.RECORD_FAILED; }
    public boolean isExempt() { return amount.signum() == 0; }
    public Set<String> declared() {
        return declaredCategories == null ? Set.of() : Arrays.stream(declaredCategories.split(",")).map(String::trim).filter(s -> !s.isEmpty())
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    public UUID getId() { return id; }
    public String getFacilityCode() { return facilityCode; }
    public UUID getPatientId() { return patientId; }
    public LocalDate getServiceDate() { return serviceDate; }
    public String getLocationCode() { return locationCode; }
    public String getLanguage() { return language; }
    public String getChannel() { return channel; }
    public String getDeviceId() { return deviceId; }
    public String getHisApptId() { return hisApptId; }
    public String getHisEncounterId() { return hisEncounterId; }
    public String getHisBillId() { return hisBillId; }
    public String getPaymentCategory() { return paymentCategory; }
    public BigDecimal getAmount() { return amount; }
    public String getCurrency() { return currency; }
    public State getState() { return state; }
    public String getGatewayRef() { return gatewayRef; }
    public String getPayUrl() { return payUrl; }
    public String getReceiptNo() { return receiptNo; }
    public UUID getVisitId() { return visitId; }
    public int getAttempts() { return attempts; }
    public String getLastError() { return lastError; }
    public Instant getPaidAt() { return paidAt; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getCreatedAt() { return createdAt; }
}
