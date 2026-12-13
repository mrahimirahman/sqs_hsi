package my.gov.moh.hqs.core.payment;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

/** HIS-01 and HIS-02 over HTTP: the HIS service (or the his-adapter mock) at {@code hqs.payment.his-api-base-url}. */
@Component
@ConditionalOnProperty(name = "hqs.payment.mode", havingValue = "http", matchIfMissing = true)
public class HttpHisApiClient implements HisApiClient {

    private final RestClient client;

    public HttpHisApiClient(HqsProperties props) {
        this.client = RestClient.builder().baseUrl(props.getPayment().getHisApiBaseUrl()).requestFactory(HttpTimeouts.factory()).build();
    }

    @Override
    public OpenEncounter openEncounter(OpenEncounterRequest req) {
        Map<String, Object> body = new HashMap<>();
        body.put("mrn", req.mrn());
        body.put("his_appt_id", req.hisApptId());
        Map<?, ?> r = client.post().uri("/v1/encounters/from-appointment").header("Idempotency-Key", req.idempotencyKey())
                .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(Map.class);
        if (r == null) {
            throw new IllegalStateException("HIS-01 returned no body");
        }
        return new OpenEncounter(str(r.get("encounter_id")), str(r.get("bill_master_id")), amount(r.get("amount_due")), str(r.get("payment_category")),
                Boolean.TRUE.equals(r.get("exempt")), str(r.get("reason_code")), str(r.get("reason")));
    }

    @Override
    public RecordedPayment recordPayment(String billId, RecordPaymentRequest req) {
        Map<String, Object> body = new HashMap<>();
        body.put("gateway_ref", req.gatewayRef());
        body.put("amount", req.amount());
        body.put("paid_at", req.paidAt() == null ? null : req.paidAt().toString());
        body.put("payment_mode", "IPAYMENT");
        Map<?, ?> r = client.post().uri("/v1/bills/{billId}/payments", billId).header("Idempotency-Key", req.idempotencyKey())
                .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(Map.class);
        if (r == null || r.get("receipt_no") == null) {
            throw new IllegalStateException("HIS-02 returned no receipt");
        }
        return new RecordedPayment(str(r.get("receipt_no")), str(r.get("bill_payment_id")));
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static BigDecimal amount(Object o) {
        return o == null ? BigDecimal.ZERO : new BigDecimal(String.valueOf(o));
    }
}
