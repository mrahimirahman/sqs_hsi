package my.gov.moh.hqs.core.notification.web;

import jakarta.servlet.http.HttpServletRequest;
import my.gov.moh.hqs.core.notification.NotificationService;
import my.gov.moh.hqs.core.notification.PushSubscription;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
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

/** API-P07 (REQ-36): the tracker registers the browser's Web Push subscription; the VAPID public key it needs comes from /public/push/config. */
@RestController
@RequestMapping("/api/v1/public")
public class PublicPushController {

    private final NotificationService notifications;
    private final TokenService tokens;
    private final HqsProperties props;

    public PublicPushController(NotificationService notifications, TokenService tokens, HqsProperties props) {
        this.notifications = notifications;
        this.tokens = tokens;
        this.props = props;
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
        PatientToken t = visitToken(token);
        if (req.keys() == null) {
            throw ApiException.validation("keys are required");
        }
        String trackerUrl = tokens.trackerUrl(token);
        NotificationService.Subscribed s = notifications.subscribe(t.getVisitId(), req.endpoint(), req.keys().p256dh(), req.keys().auth(), req.language(),
                trackerUrl, http.getHeader("User-Agent"));
        PushSubscription sub = s.subscription();
        return ResponseEntity.status(s.created() ? HttpStatus.CREATED : HttpStatus.OK)
                .body(Map.of("subscription_id", sub.getId(), "visit_id", sub.getVisitId(), "language", sub.getLanguage()));
    }

    public record UnsubscribeRequest(String endpoint) {
    }

    @DeleteMapping("/visits/{token}/push-subscription")
    public ResponseEntity<Void> unsubscribe(@PathVariable String token, @RequestBody UnsubscribeRequest req) {
        PatientToken t = visitToken(token);
        notifications.unsubscribe(t.getVisitId(), req.endpoint());
        return ResponseEntity.noContent().build();
    }

    private PatientToken visitToken(String token) {
        PatientToken t = tokens.resolve(token);
        if (t.getScope() != PatientToken.Scope.VISIT || t.getVisitId() == null) {
            throw ApiException.validation("Not a visit token");
        }
        return t;
    }
}
