package my.gov.moh.hqs.core.payment;

import my.gov.moh.hqs.core.queue.QueueViews;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Response shapes of the self-check-in endpoints (docs/spec/04: API-D10..D12, API-P13). Serialised in snake_case. */
public final class PaymentViews {

    private PaymentViews() {
    }

    public record SeriesRef(String code, String nameMs, String nameEn, String countersMs, String countersEn) {
    }

    /** Never carries the patient's name or MRN: the phone return page reads it too. */
    public record PaymentView(UUID intentId, String state, BigDecimal amount, String currency, boolean exempt, String payUrl, String qrPayload,
                              Instant expiresAt, Instant paidAt, String receiptNo, String paymentCategory) {
    }

    /** The kiosk's self-check-in answer: the ticket block is filled once a number was issued ({@code payment.state}). */
    public record SelfCheckInResponse(PaymentView payment, UUID visitId, String ticket, List<QueueViews.StepView> journey, String trackerToken,
                                      String trackerUrl, Instant issuedAt, SeriesRef series, String priorityCategory,
                                      my.gov.moh.hqs.core.visit.VisitViews.GroupView group) {
    }
}
