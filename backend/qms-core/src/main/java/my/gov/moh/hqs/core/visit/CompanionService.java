package my.gov.moh.hqs.core.visit;

import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Companion links: the patient shares a read-only tracker link with a family member (scope COMPANION, V14). At most
 * {@code COMPANION_MAX} active links per visit; each expires with the visit token and can be revoked by the patient.
 * Create and revoke are audited with the link's public id only, never a name, MRN, IC or phone.
 */
@Service
public class CompanionService {

    /** {@code COMPANION_MAX}: active companion links per visit (default 2). */
    public static final int DEFAULT_COMPANION_MAX = 2;

    private final TokenService tokens;
    private final VisitRepositories.PatientTokens repo;
    private final AuditService audit;
    private final Clock clock;
    private final int companionMax;

    public CompanionService(TokenService tokens, VisitRepositories.PatientTokens repo, AuditService audit, Clock clock,
                            @Value("${hqs.companion-max:" + DEFAULT_COMPANION_MAX + "}") int companionMax) {
        this.tokens = tokens;
        this.repo = repo;
        this.audit = audit;
        this.clock = clock;
        this.companionMax = companionMax;
    }

    public int companionMax() {
        return companionMax;
    }

    /** A new link for the visit behind the patient's token; 409 {@code TOO_MANY_COMPANIONS} at {@code COMPANION_MAX}. */
    @Transactional
    public TokenService.Issued create(PatientToken patientToken) {
        Instant now = Instant.now(clock);
        long active = repo.findByVisitIdAndScopeOrderByCreatedAtAsc(patientToken.getVisitId(), PatientToken.Scope.COMPANION).stream().filter(t -> t.isValid(now)).count();
        if (active >= companionMax) {
            throw ApiException.conflict("TOO_MANY_COMPANIONS", "At most " + companionMax + " companion links per visit; revoke one first")
                    .with("companion_max", companionMax);
        }
        TokenService.Issued issued = tokens.issueCompanion(patientToken);
        audit.record(actor(patientToken), "companion.create", "visit", patientToken.getVisitId().toString(), null,
                Map.of("companion_id", issued.token().getId().toString(), "expires_at", issued.token().getExpiresAt().toString()));
        return issued;
    }

    /** Every companion link of the visit, oldest first, revoked and expired ones included. */
    @Transactional(readOnly = true)
    public List<PatientToken> list(PatientToken patientToken) {
        return repo.findByVisitIdAndScopeOrderByCreatedAtAsc(patientToken.getVisitId(), PatientToken.Scope.COMPANION);
    }

    /** Revoke one link of this visit; idempotent. 404 when the id is not a companion link of this visit. */
    @Transactional
    public PatientToken revoke(PatientToken patientToken, UUID companionId) {
        PatientToken link = repo.findByVisitIdAndScopeOrderByCreatedAtAsc(patientToken.getVisitId(), PatientToken.Scope.COMPANION).stream()
                .filter(t -> companionId.equals(t.getId()))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("companion link"));
        if (!link.isRevoked()) {
            link.revoke(Instant.now(clock));
            repo.save(link);
            audit.record(actor(patientToken), "companion.revoke", "visit", patientToken.getVisitId().toString(),
                    Map.of("companion_id", companionId.toString()), Map.of("companion_id", companionId.toString(), "revoked", true));
        }
        return link;
    }

    private static Actor actor(PatientToken t) {
        return Actor.patient(t.getTokenHash().substring(0, 12));
    }
}
