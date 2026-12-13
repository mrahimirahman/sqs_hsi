package my.gov.moh.hqs.core.payment;

import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;

import java.time.Duration;

/**
 * Timeouts for the outbound HIS service and iPayment calls (architecture review, 13 Dec 2026): without them a hung
 * partner holds a request thread and a database connection indefinitely and can exhaust the pool.
 */
final class HttpTimeouts {

    static final Duration CONNECT = Duration.ofSeconds(3);
    static final Duration READ = Duration.ofSeconds(10);

    private HttpTimeouts() {
    }

    static ClientHttpRequestFactory factory() {
        SimpleClientHttpRequestFactory f = new SimpleClientHttpRequestFactory();
        f.setConnectTimeout(CONNECT);
        f.setReadTimeout(READ);
        return f;
    }
}
