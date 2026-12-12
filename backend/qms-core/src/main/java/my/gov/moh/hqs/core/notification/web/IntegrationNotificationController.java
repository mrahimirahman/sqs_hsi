package my.gov.moh.hqs.core.notification.web;

import my.gov.moh.hqs.core.notification.NotificationLog;
import my.gov.moh.hqs.core.notification.NotificationService;
import my.gov.moh.hqs.core.notification.PushSubscription;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The notification-worker's view of the subscriptions and its reporting channel (API-I02, API-I03). Reached with the
 * integration key; the worker never sees patient identity, only endpoints, keys and the tracker URL.
 */
@RestController
@RequestMapping("/api/v1/integration")
public class IntegrationNotificationController {

    private final NotificationService notifications;

    public IntegrationNotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    /** {@code companion}: registered through a companion link (V14); the worker leaves the rating invitation out of VISIT_DONE. */
    public record SubscriptionView(UUID id, UUID visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl,
                                   boolean companion) {
    }

    /** API-I02: the subscriptions of a visit, for delivery. */
    @GetMapping("/push-subscriptions")
    public List<SubscriptionView> subscriptions(@RequestParam("visit_id") UUID visitId, Actor actor) {
        requireIntegration(actor);
        return notifications.forVisit(visitId).stream().map(IntegrationNotificationController::view).toList();
    }

    public record ReminderSubscriptionView(UUID id, String endpoint, String p256dh, String auth, String language) {
    }

    /** API-I04: the patient-level subscriptions (API-P17) an appointment reminder goes to, by reminder id; no patient id. */
    @GetMapping("/reminder-subscriptions")
    public List<ReminderSubscriptionView> reminderSubscriptions(@RequestParam("reminder_id") UUID reminderId, Actor actor) {
        requireIntegration(actor);
        return notifications.forReminder(reminderId).stream()
                .map(s -> new ReminderSubscriptionView(s.getId(), s.getEndpoint(), s.getP256dh(), s.getAuth(), s.getLanguage())).toList();
    }

    public record OutcomeRequest(UUID visitId, UUID reminderId, String kind, String channel, String status, UUID subscriptionId, String detail) {
    }

    /**
     * API-I03: one delivery outcome; GONE removes the subscription, five FAILED in a row remove it too. An appointment
     * reminder reports {@code reminder_id} instead of {@code visit_id}; its subscription is then a patient-level one.
     */
    @PostMapping("/notifications")
    public ResponseEntity<Map<String, Object>> outcome(@RequestBody OutcomeRequest req, Actor actor) {
        requireIntegration(actor);
        if ((req.visitId() == null && req.reminderId() == null) || req.kind() == null || req.channel() == null || req.status() == null) {
            throw ApiException.validation("visit_id or reminder_id, kind, channel and status are required");
        }
        NotificationLog log = notifications.record(req.visitId(), req.reminderId(), req.kind(), req.channel(), req.status(), req.subscriptionId(),
                req.detail(), actor);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", log.getId(), "status", log.getStatus()));
    }

    private static SubscriptionView view(PushSubscription s) {
        return new SubscriptionView(s.getId(), s.getVisitId(), s.getEndpoint(), s.getP256dh(), s.getAuth(), s.getLanguage(), s.getTrackerUrl(), s.isCompanion());
    }

    private static void requireIntegration(Actor actor) {
        if (actor == null || actor.type() != Actor.Type.HIS) {
            throw ApiException.forbidden("Integration key required");
        }
    }
}
