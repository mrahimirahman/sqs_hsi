package my.gov.moh.hqs.core.shared.web;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The attempt limit of the public appointment lookup (API-P01, docs/spec/08 §3): after {@code MAX_FAILURES} failed
 * lookups from one address within an hour the lookup answers 429 until the window passes. In memory, per instance;
 * good enough for a pilot behind one gateway.
 */
@Component
public class LookupThrottle {

    static final int MAX_FAILURES = 5;
    static final Duration WINDOW = Duration.ofHours(1);

    private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
    private final Clock clock;

    public LookupThrottle(Clock clock) {
        this.clock = clock;
    }

    /** Throws 429 when the address has used up its failed attempts. */
    public void check(String key) {
        Deque<Instant> d = failures.get(key);
        if (d == null) {
            return;
        }
        synchronized (d) {
            prune(d);
            if (d.size() >= MAX_FAILURES) {
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS", "Too many failed lookups; please go to the counter or try again later");
            }
        }
    }

    public void failed(String key) {
        Deque<Instant> d = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (d) {
            prune(d);
            d.addLast(Instant.now(clock));
        }
    }

    /**
     * A successful lookup does not clear earlier failures: otherwise one valid lookup every few attempts would give an
     * unlimited number of guesses. Failures simply age out of the window.
     */
    public void succeeded(String key) {
        // intentionally nothing
    }

    private void prune(Deque<Instant> d) {
        Instant cutoff = Instant.now(clock).minus(WINDOW);
        while (!d.isEmpty() && d.peekFirst().isBefore(cutoff)) {
            d.pollFirst();
        }
    }
}
