package my.gov.moh.hqs.core.payment;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hmac;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** In-process iPayment for tests ({@code hqs.payment.mode=fake}): a test marks a payment paid, failed or cancelled. */
@Component
@ConditionalOnProperty(name = "hqs.payment.mode", havingValue = "fake")
public class FakeIpaymentGateway implements IpaymentGateway {

    private final Map<String, Status> statuses = new ConcurrentHashMap<>();
    private final Map<String, String> refsByGateway = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger();
    private final String secret;

    public FakeIpaymentGateway(HqsProperties props) {
        this.secret = props.getPayment().getIpaymentSecret();
    }

    public void pay(String gatewayRef) { statuses.put(gatewayRef, new Status(PaymentState.PAID, Instant.now())); }
    public void decline(String gatewayRef) { statuses.put(gatewayRef, new Status(PaymentState.FAILED, null)); }
    public String refOf(String gatewayRef) { return refsByGateway.get(gatewayRef); }
    public String sign(String body) { return Hmac.sha256Hex(secret, body); }

    @Override
    public Created create(CreateRequest req) {
        String gatewayRef = "FAKE-" + seq.incrementAndGet();
        statuses.put(gatewayRef, new Status(PaymentState.PENDING, null));
        refsByGateway.put(gatewayRef, req.ref());
        String payUrl = "http://ipayment.fake/pay/" + gatewayRef;
        return new Created(gatewayRef, payUrl, payUrl);
    }

    @Override
    public Status query(String gatewayRef) {
        return statuses.getOrDefault(gatewayRef, new Status(PaymentState.PENDING, null));
    }

    @Override
    public void cancel(String gatewayRef) {
        statuses.computeIfPresent(gatewayRef, (k, s) -> s.state() == PaymentState.PENDING ? new Status(PaymentState.CANCELLED, null) : s);
    }

    @Override
    public boolean verify(String body, String signature) {
        return Hmac.matches(secret, body, signature);
    }
}
