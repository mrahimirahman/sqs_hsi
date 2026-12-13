package my.gov.moh.hqs.core.visit;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hashing;
import my.gov.moh.hqs.core.shared.security.Hmac;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Base64;
import java.util.UUID;

/** Issues and resolves opaque same-day patient tokens (ADR-0008, docs/spec/08 §3, INV-7). */
@Service
public class TokenService {

    private final VisitRepositories.PatientTokens tokens;
    private final HqsProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public TokenService(VisitRepositories.PatientTokens tokens, HqsProperties props, Clock clock) {
        this.tokens = tokens;
        this.props = props;
        this.clock = clock;
    }

    /** {@code TOKEN_EXPIRY}: 23:59:59 facility time on the service date. */
    public Instant expiryFor(LocalDate serviceDate) {
        return serviceDate.atTime(LocalTime.of(23, 59, 59)).atZone(props.zone()).toInstant();
    }

    @Transactional
    public String issueForVisit(UUID visitId, LocalDate serviceDate, String via) {
        String raw = "pt_" + newSecret();
        tokens.save(new PatientToken(Hashing.sha256Hex(raw), PatientToken.Scope.VISIT, visitId, null, via, expiryFor(serviceDate), Instant.now(clock)));
        return raw;
    }

    @Transactional
    public String issueForAppointment(UUID appointmentId, LocalDate serviceDate, String via) {
        String raw = "pa_" + newSecret();
        tokens.save(new PatientToken(Hashing.sha256Hex(raw), PatientToken.Scope.APPOINTMENT, null, appointmentId, via, expiryFor(serviceDate), Instant.now(clock)));
        return raw;
    }

    @Transactional(readOnly = true)
    public PatientToken resolve(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Missing patient token");
        }
        PatientToken t = tokens.findById(Hashing.sha256Hex(raw))
                .orElseThrow(() -> new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "Unknown patient token"));
        if (t.isRevoked() && t.isCompanion()) {
            // the patient withdrew this companion link (or it was replaced): it no longer exists for the holder
            throw new ApiException(org.springframework.http.HttpStatus.NOT_FOUND, "LINK_REVOKED", "This companion link was withdrawn by the patient");
        }
        if (!t.isValid(Instant.now(clock))) {
            throw ApiException.gone("TOKEN_EXPIRED", "This link has expired");
        }
        return t;
    }

    /** The tracker (API-P03, API-P04, API-P07): a visit token or a read-only companion link. */
    @Transactional(readOnly = true)
    public PatientToken resolveTracker(String raw) {
        PatientToken t = resolve(raw);
        if ((t.getScope() != PatientToken.Scope.VISIT && t.getScope() != PatientToken.Scope.COMPANION) || t.getVisitId() == null) {
            throw ApiException.validation("Not a visit token");
        }
        return t;
    }

    /**
     * Endpoints that act for the patient (presence, on my way, feedback, reminders, companion links): the visit token
     * only. A companion link is read-only and gets 403 {@code COMPANION_READ_ONLY}.
     */
    @Transactional(readOnly = true)
    public PatientToken resolvePatient(String raw) {
        PatientToken t = resolve(raw);
        if (t.isCompanion()) {
            throw new ApiException(org.springframework.http.HttpStatus.FORBIDDEN, "COMPANION_READ_ONLY", "A companion link can only follow the ticket");
        }
        if (t.getScope() != PatientToken.Scope.VISIT || t.getVisitId() == null) {
            throw ApiException.validation("Not a visit token");
        }
        return t;
    }

    /**
     * REQ-62: the visit behind the first family member's tracker token, for "register the next family member". Only the
     * patient's own token qualifies: a companion link (read-only) cannot register anyone (EC-48). Null for no token.
     */
    @Transactional(readOnly = true)
    public UUID groupAnchor(String groupToken) {
        if (groupToken == null || groupToken.isBlank()) {
            return null;
        }
        PatientToken t = resolveTracker(groupToken.trim());
        if (t.isCompanion()) {
            throw new ApiException(org.springframework.http.HttpStatus.FORBIDDEN, "COMPANION_READ_ONLY", "A companion link cannot register family members");
        }
        return t.getVisitId();
    }

    /** A companion link for the visit behind {@code visitToken}: its own secret, the same expiry as the visit token. */
    @Transactional
    public Issued issueCompanion(PatientToken visitToken) {
        String raw = "pc_" + newSecret();
        PatientToken t = tokens.save(new PatientToken(Hashing.sha256Hex(raw), PatientToken.Scope.COMPANION, visitToken.getVisitId(), null, "COMPANION",
                visitToken.getExpiresAt(), Instant.now(clock)));
        return new Issued(t, raw);
    }

    public record Issued(PatientToken token, String raw) {
    }

    /**
     * REQ-62 (API-P20): the tracker token a family member's phone uses to open a sibling's tracker. Derived with the
     * server secret from the requesting token and the member's visit, so repeated calls return the same token and store
     * one row per requester and member instead of a new secret on every refresh.
     */
    @Transactional
    public String groupTokenFor(String requesterTokenHash, UUID memberVisitId, LocalDate serviceDate) {
        return derivedVisitToken("group|" + requesterTokenHash, memberVisitId, serviceDate, "GROUP");
    }

    /**
     * A visit token derived with the server's derivation key from {@code purpose} and the visit: the same inputs give the
     * same token, stored once, so a view that is polled or refreshed never piles up new secrets (code review, 13 Dec 2026).
     */
    @Transactional
    public String derivedVisitToken(String purpose, UUID visitId, LocalDate serviceDate, String via) {
        String raw = "pt_d" + Hmac.sha256Hex(props.getSecurity().derivationSecret(), purpose + "|" + visitId).substring(0, 40);
        String hash = Hashing.sha256Hex(raw);
        if (!tokens.existsById(hash)) {
            tokens.save(new PatientToken(hash, PatientToken.Scope.VISIT, visitId, null, via, expiryFor(serviceDate), Instant.now(clock)));
        }
        return raw;
    }

    @Transactional
    public void revokeForVisit(UUID visitId) {
        tokens.findByVisitId(visitId).forEach(PatientToken::revoke);
    }

    public String trackerUrl(String rawToken) {
        return props.getPublicBaseUrl() + "/t/" + rawToken;
    }

    private String newSecret() {
        byte[] b = new byte[24];
        random.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }
}
