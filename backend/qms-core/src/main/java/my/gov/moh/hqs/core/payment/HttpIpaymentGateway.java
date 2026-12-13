package my.gov.moh.hqs.core.payment;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hmac;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * iPayment over HTTP at {@code hqs.payment.ipayment-base-url}. In the skeleton that is the his-adapter mock; the real
 * iPayment request and callback formats are OQ-22 and are isolated behind this class.
 */
@Component
@ConditionalOnProperty(name = "hqs.payment.mode", havingValue = "http", matchIfMissing = true)
public class HttpIpaymentGateway implements IpaymentGateway {

    private static final Logger log = LoggerFactory.getLogger(HttpIpaymentGateway.class);

    private final RestClient client;
    private final String secret;

    public HttpIpaymentGateway(HqsProperties props) {
        this.client = RestClient.builder().baseUrl(props.getPayment().getIpaymentBaseUrl()).requestFactory(HttpTimeouts.factory()).build();
        this.secret = props.getPayment().getIpaymentSecret();
    }

    @Override
    public Created create(CreateRequest req) {
        Map<String, Object> body = new HashMap<>();
        body.put("ref", req.ref());
        body.put("amount", req.amount());
        body.put("description", req.description());
        body.put("return_url", req.returnUrl());
        body.put("callback_url", req.callbackUrl());
        Map<?, ?> r = client.post().uri("/v1/payments").contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(Map.class);
        if (r == null || r.get("gateway_ref") == null) {
            throw new IllegalStateException("iPayment create returned no reference");
        }
        String payUrl = String.valueOf(r.get("pay_url"));
        return new Created(String.valueOf(r.get("gateway_ref")), payUrl, r.get("qr_payload") == null ? payUrl : String.valueOf(r.get("qr_payload")));
    }

    @Override
    public Status query(String gatewayRef) {
        Map<?, ?> r = client.get().uri("/v1/payments/{ref}", gatewayRef).retrieve().body(Map.class);
        if (r == null || r.get("status") == null) {
            return new Status(PaymentState.PENDING, null);
        }
        PaymentState state = PaymentState.valueOf(String.valueOf(r.get("status")));
        Instant paidAt = r.get("paid_at") == null ? null : Instant.parse(String.valueOf(r.get("paid_at")));
        java.math.BigDecimal amount = r.get("amount") == null ? null : new java.math.BigDecimal(String.valueOf(r.get("amount")));
        String currency = r.get("currency") == null ? null : String.valueOf(r.get("currency"));
        return new Status(state, paidAt, amount, currency);
    }

    @Override
    public void cancel(String gatewayRef) {
        try {
            client.post().uri("/v1/payments/{ref}/cancel", gatewayRef).retrieve().toBodilessEntity();
        } catch (RuntimeException e) {
            log.warn("iPayment cancel of {} failed: {}", gatewayRef, e.getMessage());
        }
    }

    @Override
    public boolean verify(String body, String signature) {
        return Hmac.matches(secret, body, signature);
    }
}
