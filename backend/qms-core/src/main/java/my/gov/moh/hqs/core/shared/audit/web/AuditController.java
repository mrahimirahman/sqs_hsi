package my.gov.moh.hqs.core.shared.audit.web;

import my.gov.moh.hqs.core.shared.audit.AuditLog;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

/** API-A15 (REQ-24): the audit trail, newest first, filtered by acting user, action prefix and time. ADMIN or MANAGEMENT. */
@RestController
@RequestMapping("/api/v1/admin")
public class AuditController {

    private final AuditService.AuditLogRepository audit;
    private final Clock clock;

    public AuditController(AuditService.AuditLogRepository audit, Clock clock) {
        this.audit = audit;
        this.clock = clock;
    }

    public record AuditRow(Long id, Instant at, String actorType, String actorId, String actingUser, String actingLocation, String action,
                           String targetType, String targetId, Map<String, Object> before, Map<String, Object> after, String requestId) {
    }

    @GetMapping("/audit")
    public List<AuditRow> audit(@RequestParam(required = false) String actor, @RequestParam(required = false) String action,
                                @RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to,
                                @RequestParam(required = false, defaultValue = "100") int limit, Actor caller) {
        if (!(caller.hasRole("ADMIN") || caller.hasRole("MANAGEMENT"))) {
            throw ApiException.forbidden("ADMIN or MANAGEMENT role required");
        }
        Instant now = Instant.now(clock);
        Instant start = from != null ? from : now.minus(7, ChronoUnit.DAYS);
        Instant end = to != null ? to : now.plus(1, ChronoUnit.MINUTES);
        String who = actor == null || actor.isBlank() ? null : actor.trim();
        String what = action == null || action.isBlank() ? null : action.trim() + "%";
        return audit.search(who, what, start, end, PageRequest.of(0, Math.max(1, Math.min(limit, 500)))).stream().map(AuditController::row).toList();
    }

    private static AuditRow row(AuditLog a) {
        return new AuditRow(a.getId(), a.getAt(), a.getActorType(), a.getActorId(), a.getActingUser(), a.getActingLocation(), a.getAction(),
                a.getTargetType(), a.getTargetId(), a.getBefore(), a.getAfter(), a.getRequestId());
    }
}
