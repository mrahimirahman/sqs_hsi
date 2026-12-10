package my.gov.moh.hqs.core.payment;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * The two HIS service calls of docs/spec/13 §5: open the outpatient encounter from today's appointment (HIS-01) and
 * record an iPayment payment with its official receipt (HIS-02). Fees, exemptions and receipts stay HIS logic.
 */
public interface HisApiClient {

    record OpenEncounterRequest(String mrn, String hisApptId, String idempotencyKey) {
    }

    /** {@code reasonCode} set (MISSING_DETAILS, NOT_FOUND, ...) when the HIS cannot open the encounter for self-service. */
    record OpenEncounter(String encounterId, String billId, BigDecimal amountDue, String paymentCategory, boolean exempt,
                         String reasonCode, String reason) {
    }

    record RecordPaymentRequest(String gatewayRef, BigDecimal amount, Instant paidAt, String idempotencyKey) {
    }

    record RecordedPayment(String receiptNo, String billPaymentId) {
    }

    OpenEncounter openEncounter(OpenEncounterRequest req);

    RecordedPayment recordPayment(String billId, RecordPaymentRequest req);
}
