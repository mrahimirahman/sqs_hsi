package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.notification.NotificationService;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.CompanionService;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Companion tracking: the patient shares a read-only link to the tracker with a family member ("Kongsi dengan
 * peneman"). Create, list and revoke take the patient's visit token only; a companion link answers 403
 * {@code COMPANION_READ_ONLY}. The share URL is returned once, at creation: only its hash is stored. No response
 * carries a name, MRN, IC or phone.
 */
@RestController
@RequestMapping("/api/v1/public/visits/{token}/companions")
public class CompanionController {

    private final TokenService tokens;
    private final CompanionService companions;
    private final NotificationService notifications;
    private final VisitService visits;
    private final Clock clock;

    public CompanionController(TokenService tokens, CompanionService companions, NotificationService notifications, VisitService visits, Clock clock) {
        this.tokens = tokens;
        this.companions = companions;
        this.notifications = notifications;
        this.visits = visits;
        this.clock = clock;
    }

    public record CompanionCreated(UUID companionId, String shareUrl, Instant createdAt, Instant expiresAt, int companionMax) {
    }

    public record CompanionView(UUID companionId, Instant createdAt, Instant expiresAt, Instant revokedAt, boolean active, boolean pushSubscribed) {
    }

    public record CompanionList(int companionMax, int active, List<CompanionView> items) {
    }

    /** New companion link; 409 TOO_MANY_COMPANIONS at COMPANION_MAX active links, 409 VISIT_COMPLETED once the visit has ended. */
    @PostMapping
    public ResponseEntity<CompanionCreated> create(@PathVariable String token) {
        PatientToken t = tokens.resolvePatient(token);
        if (visits.get(t.getVisitId()).isTerminal()) {
            throw ApiException.conflict("VISIT_COMPLETED", "This visit has ended; there is nothing left to follow");
        }
        TokenService.Issued issued = companions.create(t);
        PatientToken link = issued.token();
        return ResponseEntity.status(HttpStatus.CREATED).body(new CompanionCreated(link.getId(), tokens.trackerUrl(issued.raw()), link.getCreatedAt(),
                link.getExpiresAt(), companions.companionMax()));
    }

    /** The visit's companion links, oldest first; revoked and expired ones are listed as inactive. */
    @GetMapping
    public CompanionList list(@PathVariable String token) {
        PatientToken t = tokens.resolvePatient(token);
        Instant now = Instant.now(clock);
        List<CompanionView> items = companions.list(t).stream()
                .map(c -> new CompanionView(c.getId(), c.getCreatedAt(), c.getExpiresAt(), c.getRevokedAt(), c.isValid(now),
                        c.isValid(now) && notifications.companionSubscribed(c.getId())))
                .toList();
        return new CompanionList(companions.companionMax(), (int) items.stream().filter(CompanionView::active).count(), items);
    }

    /** Revoke one link: its holder gets 404 LINK_REVOKED from then on and its push subscriptions are removed. */
    @DeleteMapping("/{companionId}")
    public ResponseEntity<Void> revoke(@PathVariable String token, @PathVariable UUID companionId) {
        PatientToken t = tokens.resolvePatient(token);
        PatientToken link = companions.revoke(t, companionId);
        notifications.removeCompanionSubscriptions(link.getId());
        return ResponseEntity.noContent().build();
    }
}
