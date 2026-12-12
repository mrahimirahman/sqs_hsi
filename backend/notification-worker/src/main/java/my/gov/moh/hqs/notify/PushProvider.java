package my.gov.moh.hqs.notify;

import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.HttpResponse;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.security.Security;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Web Push delivery (docs/spec/07 §2, REQ-36): for every subscription of the visit, an encrypted VAPID-signed push
 * through the browser's push service. Outcomes go back to qms-core (SENT, FAILED, GONE) so the subscription list heals
 * itself; the payload never carries a name or MRN.
 */
@Component
@ConditionalOnProperty(name = "hqs.push.enabled", havingValue = "true", matchIfMissing = true)
public class PushProvider implements NotificationConsumer.Provider {

    private static final Logger log = LoggerFactory.getLogger(PushProvider.class);
    private static final Set<String> KINDS = Set.of("FIVE_LEFT", "CALLED", "RECALLED", "VISIT_DONE");

    private final CoreClient core;
    private final PushService push;
    private final ObjectMapper json = new ObjectMapper();
    private final int ttlSeconds;

    public PushProvider(CoreClient core,
                        @Value("${hqs.push.vapid.public-key}") String publicKey,
                        @Value("${hqs.push.vapid.private-key}") String privateKey,
                        @Value("${hqs.push.vapid.subject}") String subject,
                        @Value("${hqs.push.ttl-sec:900}") int ttlSeconds) throws Exception {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
            Security.addProvider(new BouncyCastleProvider());
        }
        this.core = core;
        this.push = new PushService(publicKey, privateKey, subject);
        this.ttlSeconds = ttlSeconds;
        log.info("web push enabled, subject {}", subject);
    }

    @Override
    public void send(String kind, String visitId, String ticket, Map<String, Object> payload) {
        if ("APPOINTMENT_REMINDER".equals(kind)) {
            sendReminder(payload);
            return;
        }
        if (!KINDS.contains(kind) || visitId == null || visitId.isBlank() || "?".equals(visitId)) {
            return;
        }
        List<CoreClient.Subscription> subs = core.subscriptions(visitId);
        if (subs.isEmpty()) {
            core.outcome(visitId, kind, "PUSH", "SUPPRESSED", null, "no subscription");
            return;
        }
        for (CoreClient.Subscription s : subs) {
            PushMessages.Message m = PushMessages.build(kind, s.language(), payload, s.companion());
            String status;
            String detail;
            try {
                byte[] body = json.writeValueAsBytes(PushMessages.payload(m, kind, s.language(), visitId, s.trackerUrl()));
                HttpResponse response = push.send(new Notification(s.endpoint(), s.p256dh(), s.auth(), body, ttlSeconds));
                int code = response.getStatusLine().getStatusCode();
                if (code == 404 || code == 410) {
                    status = "GONE";
                } else if (code >= 200 && code < 300) {
                    status = "SENT";
                } else {
                    status = "FAILED";
                }
                detail = "HTTP " + code;
            } catch (Exception e) {
                status = "FAILED";
                detail = e.getClass().getSimpleName() + ": " + String.valueOf(e.getMessage());
            }
            log.info("notify kind={} visit={} ticket={} channel=PUSH status={} {}", kind, visitId, ticket, status, detail);
            try {
                core.outcome(visitId, kind, "PUSH", status, s.id(), detail);
            } catch (RuntimeException e) {
                log.warn("could not report outcome for {} {}: {}", kind, visitId, e.getMessage());
            }
        }
    }

    /**
     * Day-before appointment reminder: to the patient-level subscriptions (API-P17), fetched by reminder id (API-I04),
     * each in its own language; outcomes go back with the reminder id (API-I03). Without a subscription the reminder is
     * SUPPRESSED here and only the LOG line remains (no SMS gateway yet).
     */
    private void sendReminder(Map<String, Object> payload) {
        String reminderId = payload.get("reminder_id") == null ? null : String.valueOf(payload.get("reminder_id"));
        if (reminderId == null || reminderId.isBlank()) {
            return;
        }
        String kind = "APPOINTMENT_REMINDER";
        List<CoreClient.Subscription> subs = core.reminderSubscriptions(reminderId);
        if (subs.isEmpty()) {
            core.outcome(null, reminderId, kind, "PUSH", "SUPPRESSED", null, "no reminder subscription; SMS not available");
            return;
        }
        String url = payload.get("link") == null ? "" : String.valueOf(payload.get("link"));
        for (CoreClient.Subscription s : subs) {
            PushMessages.Message m = PushMessages.build(kind, s.language(), payload);
            String[] result = deliver(s, PushMessages.payload(m, kind, s.language(), reminderId, url), 86_400);
            log.info("notify kind={} reminder={} channel=PUSH status={} {}", kind, reminderId, result[0], result[1]);
            try {
                core.outcome(null, reminderId, kind, "PUSH", result[0], s.id(), result[1]);
            } catch (RuntimeException e) {
                log.warn("could not report outcome for {} {}: {}", kind, reminderId, e.getMessage());
            }
        }
    }

    /** One encrypted push; answers {status, detail}: SENT on 2xx, GONE on 404/410, else FAILED. */
    private String[] deliver(CoreClient.Subscription s, Map<String, Object> body, int ttl) {
        try {
            HttpResponse response = push.send(new Notification(s.endpoint(), s.p256dh(), s.auth(), json.writeValueAsBytes(body), ttl));
            int code = response.getStatusLine().getStatusCode();
            String status = code == 404 || code == 410 ? "GONE" : code >= 200 && code < 300 ? "SENT" : "FAILED";
            return new String[] {status, "HTTP " + code};
        } catch (Exception e) {
            return new String[] {"FAILED", e.getClass().getSimpleName() + ": " + e.getMessage()};
        }
    }
}
