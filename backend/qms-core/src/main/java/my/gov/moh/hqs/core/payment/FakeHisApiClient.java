package my.gov.moh.hqs.core.payment;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * In-process HIS service for tests and for running qms-core without the adapter ({@code hqs.payment.mode=fake}).
 * Every citizen pays RM1.00 unless a test sets a fee or a payment category for the MRN; a test can also make the next
 * HIS-02 call fail to exercise RECORD_FAILED.
 */
@Component
@ConditionalOnProperty(name = "hqs.payment.mode", havingValue = "fake")
public class FakeHisApiClient implements HisApiClient {

    private final Map<String, BigDecimal> fees = new ConcurrentHashMap<>();
    private final Map<String, String> categories = new ConcurrentHashMap<>();
    private final Map<String, OpenEncounter> byIdempotencyKey = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger();
    private final AtomicBoolean failNextPayment = new AtomicBoolean();

    public void fee(String mrn, BigDecimal amount) { fees.put(mrn, amount); }
    public void paymentCategory(String mrn, String category) { categories.put(mrn, category); }
    public void failNextPayment() { failNextPayment.set(true); }

    @Override
    public OpenEncounter openEncounter(OpenEncounterRequest req) {
        return byIdempotencyKey.computeIfAbsent(req.idempotencyKey(), k -> {
            int n = seq.incrementAndGet();
            String category = categories.getOrDefault(req.mrn(), "CITIZEN");
            BigDecimal amount = "CITIZEN".equals(category) ? fees.getOrDefault(req.mrn(), new BigDecimal("1.00")) : new BigDecimal("40.00");
            return new OpenEncounter("ENC-" + n, "BILL-" + n, amount, category, amount.signum() == 0, null, null);
        });
    }

    @Override
    public RecordedPayment recordPayment(String billId, RecordPaymentRequest req) {
        if (failNextPayment.getAndSet(false)) {
            throw new IllegalStateException("HIS unavailable (simulated)");
        }
        int n = seq.incrementAndGet();
        return new RecordedPayment("R-" + billId + "-" + n, "BP-" + n);
    }
}
