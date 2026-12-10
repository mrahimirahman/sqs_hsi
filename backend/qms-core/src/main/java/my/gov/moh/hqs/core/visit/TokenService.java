package my.gov.moh.hqs.core.visit;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hashing;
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
        if (!t.isValid(Instant.now(clock))) {
            throw ApiException.gone("TOKEN_EXPIRED", "This link has expired");
        }
        return t;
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
