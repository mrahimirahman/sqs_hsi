package my.gov.moh.hqs.core.payment;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * iPayment (Jabatan Akauntan Negara) as the QMS uses it: create a payment and send the patient to the hosted page,
 * verify the signed callback, re-query the status before trusting it (docs/spec/13 §3, §10).
 */
public interface IpaymentGateway {

    enum PaymentState { PENDING, PAID, FAILED, CANCELLED }

    record CreateRequest(String ref, BigDecimal amount, String description, String returnUrl, String callbackUrl) {
    }

    /** {@code qrPayload} is what a kiosk shows as DuitNow QR; the hosted page is {@code payUrl}. */
    record Created(String gatewayRef, String payUrl, String qrPayload) {
    }

    /** {@code amount} and {@code currency} as the gateway reports them (null when the gateway does not say). */
    record Status(PaymentState state, Instant paidAt, BigDecimal amount, String currency) {
        public Status(PaymentState state, Instant paidAt) {
            this(state, paidAt, null, null);
        }
    }

    Created create(CreateRequest req);

    Status query(String gatewayRef);

    void cancel(String gatewayRef);

    /** True when {@code signature} is the gateway's HMAC of {@code body}. */
    boolean verify(String body, String signature);
}
