package my.gov.moh.hqs.adapter.mock;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * iPayment as the walking skeleton sees it: create a payment, a hosted page where the patient pays or cancels, a signed
 * callback to the QMS, a status query and a cancel. The real request and callback formats are OQ-22; only
 * {@code HttpIpaymentGateway} in qms-core knows this shape.
 */
@RestController
@RequestMapping("/mock/ipayment")
@Profile("mock")
public class MockIpaymentController {

    private static final Logger log = LoggerFactory.getLogger(MockIpaymentController.class);

    private final Map<String, Map<String, Object>> payments = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger(5000);
    private final String publicBaseUrl;
    private final String secret;
    private final RestClient http = RestClient.create();

    public MockIpaymentController(@Value("${hqs.mock.public-base-url:http://localhost:8081}") String publicBaseUrl,
                                  @Value("${hqs.mock.ipayment-secret:dev-ipayment-secret}") String secret) {
        this.publicBaseUrl = publicBaseUrl.replaceAll("/+$", "");
        this.secret = secret;
    }

    public record CreateRequest(String ref, BigDecimal amount, String description, @JsonProperty("return_url") String returnUrl,
                                @JsonProperty("callback_url") String callbackUrl) {
    }

    @PostMapping("/v1/payments")
    public Map<String, Object> create(@RequestBody CreateRequest req) {
        String gatewayRef = "IPM" + seq.incrementAndGet();
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("gateway_ref", gatewayRef);
        p.put("ref", req.ref());
        p.put("amount", req.amount());
        p.put("description", req.description());
        p.put("return_url", req.returnUrl());
        p.put("callback_url", req.callbackUrl());
        p.put("status", "PENDING");
        p.put("pay_url", publicBaseUrl + "/mock/ipayment/pay/" + gatewayRef);
        payments.put(gatewayRef, p);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("gateway_ref", gatewayRef);
        out.put("pay_url", p.get("pay_url"));
        out.put("qr_payload", p.get("pay_url"));
        return out;
    }

    @GetMapping("/v1/payments/{ref}")
    public ResponseEntity<Map<String, Object>> status(@PathVariable String ref) {
        Map<String, Object> p = payments.get(ref);
        if (p == null) {
            return ResponseEntity.notFound().build();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("gateway_ref", ref);
        out.put("status", p.get("status"));
        out.put("amount", p.get("amount"));
        out.put("paid_at", p.get("paid_at"));
        return ResponseEntity.ok(out);
    }

    @PostMapping("/v1/payments/{ref}/cancel")
    public ResponseEntity<Map<String, Object>> cancel(@PathVariable String ref) {
        Map<String, Object> p = payments.get(ref);
        if (p == null) {
            return ResponseEntity.notFound().build();
        }
        if ("PENDING".equals(p.get("status"))) {
            p.put("status", "CANCELLED");
        }
        return ResponseEntity.ok(Map.of("status", p.get("status")));
    }

    /** The hosted page the patient's phone opens (DuitNow QR on the kiosk, or the phone path). */
    @GetMapping(value = "/pay/{ref}", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> page(@PathVariable String ref) {
        Map<String, Object> p = payments.get(ref);
        if (p == null) {
            return ResponseEntity.status(404).contentType(MediaType.TEXT_HTML).body("<!doctype html><title>iPayment</title><p>Unknown payment.</p>");
        }
        String status = String.valueOf(p.get("status"));
        String amount = new BigDecimal(String.valueOf(p.get("amount"))).setScale(2).toPlainString();
        String body = "PENDING".equals(status)
                ? """
                  <p class="amt">RM %s</p>
                  <p class="desc">%s</p>
                  <form method="post" action="/mock/ipayment/pay/%s/decide">
                    <button class="pay" name="outcome" value="PAID" data-testid="ipay-pay">Bayar · FPX (simulasi)</button>
                    <button class="cancel" name="outcome" value="CANCELLED" data-testid="ipay-cancel">Batal</button>
                  </form>
                  """.formatted(amount, escape(String.valueOf(p.get("description"))), ref)
                : "<p class=\"amt\">%s</p><p class=\"desc\">Rujukan %s · RM %s</p>".formatted("PAID".equals(status) ? "Bayaran diterima" : status, ref, amount);
        String html = """
                <!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
                <title>iPayment (simulasi)</title>
                <style>body{font-family:system-ui,sans-serif;background:#f3f4f6;margin:0;padding:24px;color:#111827}
                .card{max-width:420px;margin:0 auto;background:#fff;border-radius:12px;padding:24px;box-shadow:0 2px 8px rgba(0,0,0,.08)}
                h1{font-size:18px;margin:0 0 4px}.sub{color:#6b7280;font-size:13px;margin:0 0 20px}.amt{font-size:40px;font-weight:700;margin:0}
                .desc{color:#374151;margin:4px 0 20px}button{display:block;width:100%%;padding:14px;font-size:17px;border-radius:8px;border:0;margin-top:10px;cursor:pointer}
                .pay{background:#1d4ed8;color:#fff}.cancel{background:#e5e7eb;color:#111827}.note{font-size:12px;color:#9ca3af;margin-top:16px}</style></head>
                <body><div class="card"><h1>iPayment · Kerajaan Persekutuan</h1><p class="sub">Halaman simulasi untuk walking skeleton QMS HSI (bukan gerbang sebenar)</p>
                %s<p class="note">Rujukan %s</p></div></body></html>
                """.formatted(body, ref);
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML).body(html);
    }

    /** The patient pressed Bayar or Batal: sign and send the callback, then send the browser back to the QMS. */
    @PostMapping("/pay/{ref}/decide")
    public ResponseEntity<Void> decide(@PathVariable String ref, @RequestParam String outcome) {
        Map<String, Object> p = payments.get(ref);
        if (p == null) {
            return ResponseEntity.notFound().build();
        }
        if ("PENDING".equals(p.get("status"))) {
            p.put("status", "PAID".equals(outcome) ? "PAID" : "CANCELLED");
            if ("PAID".equals(outcome)) {
                p.put("paid_at", Instant.now().toString());
            }
            notifyQms(p);
        }
        String back = String.valueOf(p.get("return_url"));
        back += (back.contains("?") ? "&" : "?") + "ref=" + ref + "&status=" + p.get("status");
        return ResponseEntity.status(HttpStatus.SEE_OTHER).header(HttpHeaders.LOCATION, back).location(URI.create(back)).build();
    }

    private void notifyQms(Map<String, Object> p) {
        String body = "{\"gateway_ref\":\"%s\",\"ref\":\"%s\",\"status\":\"%s\",\"amount\":\"%s\",\"paid_at\":%s}".formatted(
                p.get("gateway_ref"), p.get("ref"), p.get("status"), p.get("amount"), p.get("paid_at") == null ? "null" : "\"" + p.get("paid_at") + "\"");
        try {
            http.post().uri(String.valueOf(p.get("callback_url"))).contentType(MediaType.APPLICATION_JSON)
                    .header("X-IPayment-Signature", hmac(body)).body(body).retrieve().toBodilessEntity();
        } catch (RuntimeException e) {
            log.warn("callback to {} failed: {} (the QMS re-queries the status)", p.get("callback_url"), e.getMessage());
        }
    }

    private String hmac(String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
