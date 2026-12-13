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
import java.net.URI;

/**
 * Owns the Web Push subscriptions and the delivery log (docs/spec/07). Delivery itself happens in the
 * notification-worker, which reads the subscriptions and writes the outcomes through the integration API, so the
 * VAPID private key never lives in qms-core.
 */
@Service
public class NotificationService {

    public static final int MAX_SUBSCRIPTIONS_PER_VISIT = 5;
    public static final int MAX_REMINDER_SUBSCRIPTIONS_PER_PATIENT = 5;

    private final NotificationRepositories.PushSubscriptions subscriptions;
    private final NotificationRepositories.PatientPushSubscriptions patientSubscriptions;
    private final NotificationRepositories.Reminders reminders;
    private final NotificationRepositories.Logs logs;
    private final Clock clock;

    public NotificationService(NotificationRepositories.PushSubscriptions subscriptions, NotificationRepositories.PatientPushSubscriptions patientSubscriptions,
                               NotificationRepositories.Reminders reminders, NotificationRepositories.Logs logs, Clock clock) {
        this.subscriptions = subscriptions;
        this.patientSubscriptions = patientSubscriptions;
        this.reminders = reminders;
        this.logs = logs;
        this.clock = clock;
    }

    public record Subscribed(PushSubscription subscription, boolean created) {
    }

    /** API-P07: register or refresh the browser's subscription; the same endpoint is one row however often it is sent. */
    @Transactional
    public Subscribed subscribe(UUID visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl, String userAgent) {
        return subscribe(visitId, endpoint, p256dh, auth, language, trackerUrl, userAgent, null);
    }

    /**
     * API-P07 with a companion link ({@code companionTokenId} set): the companion's phone follows the same visit and
     * counts towards the same {@link #MAX_SUBSCRIPTIONS_PER_VISIT}.
     */
    @Transactional
    public Subscribed subscribe(UUID visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl, String userAgent,
                                UUID companionTokenId) {
        checkEndpoint(endpoint);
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
                s.setCompanionTokenId(companionTokenId);
                return new Subscribed(s, false);
            }
        }
        if (subscriptions.countByVisitId(visitId) >= MAX_SUBSCRIPTIONS_PER_VISIT) {
            throw ApiException.conflict("TOO_MANY_SUBSCRIPTIONS", "At most " + MAX_SUBSCRIPTIONS_PER_VISIT + " devices per visit");
        }
        PushSubscription created = new PushSubscription(visitId, endpoint, p256dh, auth, language, trackerUrl, userAgent, now);
        created.setCompanionTokenId(companionTokenId);
        PushSubscription s = subscriptions.save(created);
        return new Subscribed(s, true);
    }

    /** API-P07 DELETE: the patient switched notifications off in the tracker. */
    @Transactional
    public boolean unsubscribe(UUID visitId, String endpoint) {
        Optional<PushSubscription> s = subscriptions.findByEndpoint(endpoint).filter(x -> x.getVisitId().equals(visitId));
        s.ifPresent(subscriptions::delete);
        return s.isPresent();
    }

    /** API-P07 DELETE with a companion link: only the browser that link registered. */
    @Transactional
    public boolean unsubscribeCompanion(UUID visitId, UUID companionTokenId, String endpoint) {
        Optional<PushSubscription> s = subscriptions.findByEndpoint(endpoint)
                .filter(x -> x.getVisitId().equals(visitId) && companionTokenId.equals(x.getCompanionTokenId()));
        s.ifPresent(subscriptions::delete);
        return s.isPresent();
    }

    /** A revoked companion link stops buzzing: its browsers are removed. */
    @Transactional
    public int removeCompanionSubscriptions(UUID companionTokenId) {
        List<PushSubscription> subs = subscriptions.findByCompanionTokenId(companionTokenId);
        subscriptions.deleteAll(subs);
        return subs.size();
    }

    @Transactional(readOnly = true)
    public boolean companionSubscribed(UUID companionTokenId) {
        return !subscriptions.findByCompanionTokenId(companionTokenId).isEmpty();
    }

    public record ReminderSubscribed(PatientPushSubscription subscription, boolean created) {
    }

    /**
     * API-P17: "Remind me about future appointments". Keeps the browser's subscription against the patient (resolved
     * from the visit token by the caller), so the day-before reminder can reach it before the next visit exists.
     */
    @Transactional
    public ReminderSubscribed subscribeReminders(UUID patientId, String endpoint, String p256dh, String auth, String language, String userAgent) {
        checkEndpoint(endpoint);
        if (p256dh == null || p256dh.isBlank() || auth == null || auth.isBlank()) {
            throw ApiException.validation("keys.p256dh and keys.auth are required");
        }
        Instant now = Instant.now(clock);
        Optional<PatientPushSubscription> existing = patientSubscriptions.findByPatientIdAndEndpoint(patientId, endpoint);
        if (existing.isPresent()) {
            existing.get().refresh(p256dh, auth, language, now);
            return new ReminderSubscribed(existing.get(), false);
        }
        if (patientSubscriptions.countByPatientId(patientId) >= MAX_REMINDER_SUBSCRIPTIONS_PER_PATIENT) {
            throw ApiException.conflict("TOO_MANY_SUBSCRIPTIONS", "At most " + MAX_REMINDER_SUBSCRIPTIONS_PER_PATIENT + " devices per patient receive reminders");
        }
        PatientPushSubscription s = patientSubscriptions.save(new PatientPushSubscription(patientId, endpoint, p256dh, auth, language, userAgent, now));
        return new ReminderSubscribed(s, true);
    }

    /** API-P17 DELETE: stop reminders on this browser for this patient. */
    @Transactional
    public boolean unsubscribeReminders(UUID patientId, String endpoint) {
        Optional<PatientPushSubscription> s = patientSubscriptions.findByPatientIdAndEndpoint(patientId, endpoint);
        s.ifPresent(patientSubscriptions::delete);
        return s.isPresent();
    }

    /** API-I04: the patient-level subscriptions a reminder goes to, looked up by the reminder so the worker never holds a patient id. */
    @Transactional(readOnly = true)
    public List<PatientPushSubscription> forReminder(UUID reminderId) {
        return reminders.findById(reminderId).map(r -> patientSubscriptions.findByPatientIdOrderByCreatedAtAsc(r.getPatientId())).orElseThrow(
                () -> ApiException.notFound("reminder " + reminderId));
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
        return record(visitId, null, kind, channel, status, subscriptionId, detail, actor);
    }

    /** API-I03 with a reminder instead of a visit: the subscription is then a patient-level one (API-P17). */
    @Transactional
    public NotificationLog record(UUID visitId, UUID reminderId, String kind, String channel, String status, UUID subscriptionId, String detail, Actor actor) {
        Instant now = Instant.now(clock);
        if (reminderId != null) {
            if (subscriptionId != null) {
                patientSubscriptions.findById(subscriptionId).ifPresent(s -> {
                    switch (status) {
                        case "SENT" -> s.succeeded(now);
                        case "GONE" -> patientSubscriptions.delete(s);
                        case "FAILED" -> {
                            s.failed();
                            if (s.getFailures() >= 5) {
                                patientSubscriptions.delete(s);
                            }
                        }
                        default -> { }
                    }
                });
            }
            return logs.save(new NotificationLog(visitId, kind, channel, status, subscriptionId, detail, now).forReminder(reminderId));
        }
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

    private my.gov.moh.hqs.core.shared.config.HqsProperties props;

    @org.springframework.beans.factory.annotation.Autowired
    void setProps(my.gov.moh.hqs.core.shared.config.HqsProperties props) {
        this.props = props;
    }

    /**
     * A subscription endpoint must be https at one of the browsers' push services (hqs.security.push-endpoint-hosts),
     * so the notification-worker can never be made to POST to an internal address (SSRF). '*' only in dev and test.
     */
    void checkEndpoint(String endpoint) {
        URI uri;
        try {
            uri = endpoint == null ? null : URI.create(endpoint);
        } catch (IllegalArgumentException e) {
            uri = null;
        }
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null) {
            throw ApiException.validation("endpoint must be an https URL");
        }
        java.util.List<String> hosts = props == null ? java.util.List.of("*") : props.getSecurity().getPushEndpointHosts();
        String host = uri.getHost().toLowerCase();
        boolean ok = hosts.contains("*") || hosts.stream().anyMatch(h -> host.equals(h) || host.endsWith("." + h));
        if (!ok) {
            throw ApiException.validation("endpoint is not a known Web Push service");
        }
    }
}
