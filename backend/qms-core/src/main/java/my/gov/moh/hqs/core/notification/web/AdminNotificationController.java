package my.gov.moh.hqs.core.notification.web;

import my.gov.moh.hqs.core.notification.NotificationLog;
import my.gov.moh.hqs.core.notification.NotificationService;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** The delivery log for the monitor (docs/spec/07 §6): last 24 hours, or one visit. ADMIN or MANAGEMENT. */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminNotificationController {

    private final NotificationService notifications;

    public AdminNotificationController(NotificationService notifications) {
        this.notifications = notifications;
    }

    public record LogRow(UUID id, UUID visitId, UUID reminderId, String kind, String channel, String status, UUID subscriptionId, String detail, Instant createdAt) {
    }

    @GetMapping("/notifications")
    public List<LogRow> recent(@RequestParam(value = "visit_id", required = false) UUID visitId,
                               @RequestParam(required = false, defaultValue = "100") int limit, Actor actor) {
        return notifications.recent(visitId, limit).stream().map(AdminNotificationController::row).toList();
    }

    private static LogRow row(NotificationLog l) {
        return new LogRow(l.getId(), l.getVisitId(), l.getReminderId(), l.getKind(), l.getChannel(), l.getStatus(), l.getSubscriptionId(), l.getDetail(), l.getCreatedAt());
    }
}
