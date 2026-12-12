package my.gov.moh.hqs.core.notification.web;

import jakarta.servlet.http.HttpServletRequest;
import my.gov.moh.hqs.core.notification.NotificationService;
import my.gov.moh.hqs.core.notification.PushSubscription;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * API-P07 (REQ-36): the tracker registers the browser's Web Push subscription; the VAPID public key it needs comes from /public/push/config.
 * API-P17: the same subscription kept against the patient for appointment reminders.
 */
@RestController
@RequestMapping("/api/v1/public")
public class PublicPushController {

    private final NotificationService notifications;
    private final TokenService tokens;
    private final HqsProperties props;
    private final VisitRepositories.Visits visits;

    public PublicPushController(NotificationService notifications, TokenService tokens, HqsProperties props, VisitRepositories.Visits visits) {
        this.notifications = notifications;
        this.tokens = tokens;
        this.props = props;
        this.visits = visits;
    }

    /** What the patient app needs before it can subscribe. */
    @GetMapping("/push/config")
    public Map<String, Object> config() {
        String key = props.getPush().getVapidPublicKey();
        return Map.of("enabled", key != null && !key.isBlank(), "vapid_public_key", key == null ? "" : key);
    }

    public record Keys(String p256dh, String auth) {
    }

    public record SubscriptionRequest(String endpoint, Keys keys, String language) {
    }

    @PostMapping("/visits/{token}/push-subscription")
    public ResponseEntity<Map<String, Object>> subscribe(@PathVariable String token, @RequestBody SubscriptionRequest req, HttpServletRequest http) {
        // the patient's phone or a companion's (read-only link): the notification opens the same link it was registered with
        PatientToken t = tokens.resolveTracker(token);
        if (req.keys() == null) {
            throw ApiException.validation("keys are required");
        }
        String trackerUrl = tokens.trackerUrl(token);
        NotificationService.Subscribed s = notifications.subscribe(t.getVisitId(), req.endpoint(), req.keys().p256dh(), req.keys().auth(), req.language(),
                trackerUrl, http.getHeader("User-Agent"), t.isCompanion() ? t.getId() : null);
        PushSubscription sub = s.subscription();
        return ResponseEntity.status(s.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(Map.of("subscription_id", sub.getId(), "visit_id", sub.getVisitId(), "language", sub.getLanguage()));
    }

    public record UnsubscribeRequest(String endpoint) {
    }

    @DeleteMapping("/visits/{token}/push-subscription")
    public ResponseEntity<Void> unsubscribe(@PathVariable String token, @RequestBody UnsubscribeRequest req) {
        PatientToken t = tokens.resolveTracker(token);
        if (t.isCompanion()) {
            notifications.unsubscribeCompanion(t.getVisitId(), t.getId(), req.endpoint());
        } else {
            notifications.unsubscribe(t.getVisitId(), req.endpoint());
        }
        return ResponseEntity.noContent().build();
    }

    /**
     * API-P17: "Remind me about future appointments". The subscription is kept against the visit's patient, so the
     * day-before reminder reaches this browser before the next visit exists. The answer never carries the patient id.
     */
    @PostMapping("/visits/{token}/reminder-subscription")
    public ResponseEntity<Map<String, Object>> subscribeReminders(@PathVariable String token, @RequestBody SubscriptionRequest req, HttpServletRequest http) {
        PatientToken t = visitToken(token);
        if (req.keys() == null) {
            throw ApiException.validation("keys are required");
        }
        NotificationService.ReminderSubscribed s = notifications.subscribeReminders(patientOf(t), req.endpoint(), req.keys().p256dh(), req.keys().auth(),
                req.language(), http.getHeader("User-Agent"));
        return ResponseEntity.status(s.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(Map.of("subscription_id", s.subscription().getId(), "reminders", true, "language", s.subscription().getLanguage()));
    }

    /** API-P17 DELETE: no more reminders on this browser for this patient; 204 whether or not it was registered. */
    @DeleteMapping("/visits/{token}/reminder-subscription")
    public ResponseEntity<Void> unsubscribeReminders(@PathVariable String token, @RequestBody UnsubscribeRequest req) {
        PatientToken t = visitToken(token);
        if (req == null || req.endpoint() == null || req.endpoint().isBlank()) {
            throw ApiException.validation("endpoint is required");
        }
        notifications.unsubscribeReminders(patientOf(t), req.endpoint());
        return ResponseEntity.noContent().build();
    }

    private java.util.UUID patientOf(PatientToken t) {
        return visits.findById(t.getVisitId()).orElseThrow(() -> ApiException.notFound("visit")).getPatientId();
    }

    /** Reminders act for the patient: the visit token only; a companion link answers 403 COMPANION_READ_ONLY. */
    private PatientToken visitToken(String token) {
        return tokens.resolvePatient(token);
    }
}
