package my.gov.moh.hqs.core.notification;

import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Owns the Web Push subscriptions and the delivery log (docs/spec/07). Delivery itself happens in the
 * notification-worker, which reads the subscriptions and writes the outcomes through the integration API, so the
 * VAPID private key never lives in qms-core.
 */
@Service
public class NotificationService {

    public static final int MAX_SUBSCRIPTIONS_PER_VISIT = 5;

    private final NotificationRepositories.PushSubscriptions subscriptions;
    private final NotificationRepositories.Logs logs;
    private final Clock clock;

    public NotificationService(NotificationRepositories.PushSubscriptions subscriptions, NotificationRepositories.Logs logs, Clock clock) {
        this.subscriptions = subscriptions;
        this.logs = logs;
        this.clock = clock;
    }

    public record Subscribed(PushSubscription subscription, boolean created) {
    }

    /** API-P07: register or refresh the browser's subscription; the same endpoint is one row however often it is sent. */
    @Transactional
    public Subscribed subscribe(UUID visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl, String userAgent) {
        if (endpoint == null || !endpoint.startsWith("https://")) {
            throw ApiException.validation("endpoint must be an https URL");
        }
        if (p256dh == null || p256dh.isBlank() || auth == null || auth.isBlank()) {
            throw ApiException.validation("keys.p256dh and keys.auth are required");
        }
        Instant now = Instant.now(clock);
        Optional<PushSubscription> existing = subscriptions.findByEndpoint(endpoint);
        if (existing.isPresent()) {
            PushSubscription s = existing.get();
            if (!s.getVisitId().equals(visitId)) {
                // the same browser, a new visit (e.g. tomorrow): the subscription follows the visit it was last registered for
                subscriptions.delete(s);
                subscriptions.flush();
            } else {
                s.refresh(p256dh, auth, language, trackerUrl);
                return new Subscribed(s, false);
            }
        }
        if (subscriptions.countByVisitId(visitId) >= MAX_SUBSCRIPTIONS_PER_VISIT) {
            throw ApiException.conflict("TOO_MANY_SUBSCRIPTIONS", "At most " + MAX_SUBSCRIPTIONS_PER_VISIT + " devices per visit");
        }
        PushSubscription s = subscriptions.save(new PushSubscription(visitId, endpoint, p256dh, auth, language, trackerUrl, userAgent, now));
        return new Subscribed(s, true);
    }

    /** API-P07 DELETE: the patient switched notifications off in the tracker. */
    @Transactional
    public boolean unsubscribe(UUID visitId, String endpoint) {
        Optional<PushSubscription> s = subscriptions.findByEndpoint(endpoint).filter(x -> x.getVisitId().equals(visitId));
        s.ifPresent(subscriptions::delete);
        return s.isPresent();
    }

    @Transactional(readOnly = true)
    public List<PushSubscription> forVisit(UUID visitId) {
        return subscriptions.findByVisitIdOrderByCreatedAtAsc(visitId);
    }

    @Transactional(readOnly = true)
    public boolean hasSubscription(UUID visitId) {
        return subscriptions.countByVisitId(visitId) > 0;
    }

    /**
     * API-I03: the worker reports one delivery attempt. A GONE outcome (404/410 from the push service) removes the
     * subscription; a failure counts against it and the fifth consecutive failure removes it too.
     */
    @Transactional
    public NotificationLog record(UUID visitId, String kind, String channel, String status, UUID subscriptionId, String detail, Actor actor) {
        Instant now = Instant.now(clock);
        if (subscriptionId != null) {
            subscriptions.findById(subscriptionId).ifPresent(s -> {
                switch (status) {
                    case "SENT" -> s.succeeded(now);
                    case "GONE" -> subscriptions.delete(s);
                    case "FAILED" -> {
                        s.failed();
                        if (s.getFailures() >= 5) {
                            subscriptions.delete(s);
                        }
                    }
                    default -> { }
                }
            });
        }
        return logs.save(new NotificationLog(visitId, kind, channel, status, subscriptionId, detail, now));
    }

    @Transactional(readOnly = true)
    public List<NotificationLog> recent(UUID visitId, int limit) {
        int n = Math.max(1, Math.min(limit, 500));
        return visitId != null ? logs.findByVisitIdOrderByCreatedAtDesc(visitId, PageRequest.of(0, n))
                : logs.findByCreatedAtGreaterThanEqualOrderByCreatedAtDesc(Instant.now(clock).minus(1, ChronoUnit.DAYS), PageRequest.of(0, n));
    }
}
