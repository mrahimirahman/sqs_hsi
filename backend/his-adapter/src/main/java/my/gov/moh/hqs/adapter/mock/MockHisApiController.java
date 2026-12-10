package my.gov.moh.hqs.adapter.mock;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.Period;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The HIS service calls of docs/spec/13 §5 as the walking skeleton's HIS: HIS-01 opens the outpatient encounter from
 * today's appointment and computes the registration fee, HIS-02 records an iPayment payment with the official receipt.
 * Fee rule of the mock: citizens RM1.00; citizens aged 60 and over, and pensioners, exempt; non-citizens RM40.00 in
 * payment category FOREIGN, which the QMS sends to the counter. Everything is in memory for the day.
 */
@RestController
@RequestMapping("/mock/his-api/v1")
@Profile("mock")
public class MockHisApiController {

    private final Clock clock = Clock.system(ZoneId.of("Asia/Kuala_Lumpur"));
    private final Map<String, Map<String, Object>> encountersByKey = new ConcurrentHashMap<>();
    private final Map<String, Map<String, Object>> billsById = new ConcurrentHashMap<>();
    private final List<Map<String, Object>> payments = new CopyOnWriteArrayList<>();
    private final Map<String, Map<String, Object>> paymentsByKey = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger(1000);
    private final AtomicBoolean failNextPayment = new AtomicBoolean();

    public record OpenRequest(String mrn, @JsonProperty("his_appt_id") String hisApptId) {
    }

    /** HIS-01. Idempotent on the Idempotency-Key header, and on (mrn, day) regardless. */
    @PostMapping("/encounters/from-appointment")
    public ResponseEntity<Map<String, Object>> openEncounter(@RequestBody OpenRequest req, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        Map<String, Object> patient = MockHisController.PATIENTS.get(req.mrn());
        if (patient == null) {
            return ResponseEntity.status(404).body(Map.of("reason_code", "NOT_FOUND", "reason", "Patient not in the HIS"));
        }
        String dayKey = req.mrn() + ":" + LocalDate.now(clock);
        Map<String, Object> enc;
        synchronized (encountersByKey) { // no nested computeIfAbsent on a concurrent map (it may throw "Recursive update")
            enc = key == null ? null : encountersByKey.get(key);
            if (enc == null) {
                enc = encountersByKey.get(dayKey);
                if (enc == null) {
                    enc = newEncounter(req, patient);
                    encountersByKey.put(dayKey, enc);
                }
                if (key != null) {
                    encountersByKey.put(key, enc);
                }
            }
        }
        return ResponseEntity.ok(enc);
    }

    private Map<String, Object> newEncounter(OpenRequest req, Map<String, Object> patient) {
        int n = seq.incrementAndGet();
        LocalDate dob = LocalDate.parse(String.valueOf(patient.get("dob")));
        int age = Period.between(dob, LocalDate.now(clock)).getYears();
        @SuppressWarnings("unchecked") List<String> flags = (List<String>) patient.get("flags");
        boolean citizen = "MYS".equals(patient.get("nationality"));
        String category = citizen ? "CITIZEN" : "FOREIGN";
        boolean exempt = citizen && (age >= 60 || flags.contains("PENSIONER"));
        BigDecimal amount = !citizen ? new BigDecimal("40.00") : exempt ? BigDecimal.ZERO.setScale(2) : new BigDecimal("1.00");
        Map<String, Object> enc = new LinkedHashMap<>();
        enc.put("encounter_id", "ENC-" + n);
        enc.put("bill_master_id", "BILL-" + n);
        enc.put("mrn", req.mrn());
        enc.put("his_appt_id", req.hisApptId());
        enc.put("payment_category", category);
        enc.put("amount_due", amount);
        enc.put("exempt", exempt);
        enc.put("opened_at", OffsetDateTime.now(clock).toString());
        Map<String, Object> bill = new LinkedHashMap<>(enc);
        bill.put("payment_status", exempt ? "EXEMPT" : "UNPAID");
        billsById.put("BILL-" + n, bill);
        return enc;
    }

    public record PaymentRequest(@JsonProperty("gateway_ref") String gatewayRef, BigDecimal amount, @JsonProperty("paid_at") String paidAt,
                                 @JsonProperty("payment_mode") String paymentMode) {
    }

    /** HIS-02: {@code insertBillPaymentWithReceipt} with payment mode IPAYMENT; the receipt number is official. */
    @PostMapping("/bills/{billId}/payments")
    public ResponseEntity<Map<String, Object>> recordPayment(@PathVariable String billId, @RequestBody PaymentRequest req,
                                                             @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        if (failNextPayment.getAndSet(false)) {
            return ResponseEntity.status(503).body(Map.of("reason_code", "HIS_UNAVAILABLE", "reason", "Simulated HIS outage"));
        }
        Map<String, Object> bill = billsById.get(billId);
        if (bill == null) {
            return ResponseEntity.status(404).body(Map.of("reason_code", "NOT_FOUND", "reason", "Unknown bill " + billId));
        }
        String k = key != null ? key : billId + ":" + req.gatewayRef();
        Map<String, Object> payment = paymentsByKey.computeIfAbsent(k, x -> {
            int n = seq.incrementAndGet();
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("bill_payment_id", "BP-" + n);
            p.put("bill_master_id", billId);
            p.put("receipt_no", "R" + LocalDate.now(clock).getYear() + "-" + String.format("%06d", n));
            p.put("gateway_ref", req.gatewayRef());
            p.put("amount", req.amount());
            p.put("payment_mode", req.paymentMode() == null ? "IPAYMENT" : req.paymentMode());
            p.put("paid_at", req.paidAt() == null ? OffsetDateTime.now(clock).toString() : req.paidAt());
            bill.put("payment_status", "PAID");
            payments.add(p);
            return p;
        });
        return ResponseEntity.ok(payment);
    }

    /** What the finance unit would reconcile against the iPayment settlement report (docs/spec/13 §9). */
    @GetMapping("/payments")
    public List<Map<String, Object>> payments() {
        return payments;
    }

    /** Test hook: the next HIS-02 call answers 503, so the QMS shows RECORD_FAILED and retries. */
    @PostMapping("/fail-next-payment")
    public Map<String, Object> failNextPayment() {
        failNextPayment.set(true);
        return Map.of("armed", true);
    }
}
