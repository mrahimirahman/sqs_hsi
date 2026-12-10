package my.gov.moh.hqs.core.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Optional;

/** Issues and verifies staff JWTs (HS256 in the skeleton; RS256 with the secret store in the pilot). */
@Service
public class JwtService {

    private final SecretKey key;
    private final HqsProperties props;
    private final Clock clock;

    public JwtService(HqsProperties props, Clock clock) {
        String secret = props.getSecurity().getJwtSecret();
        if (secret == null || secret.length() < 32) {
            throw new IllegalStateException("hqs.security.jwt-secret must be at least 32 characters");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.props = props;
        this.clock = clock;
    }

    public record Issued(String token, Instant expiresAt) {
    }

    public Issued issue(String username, List<String> roles, List<String> stationIds) {
        Instant now = Instant.now(clock);
        Instant exp = now.plus(props.getSecurity().getStaffJwtTtl());
        String token = Jwts.builder()
                .subject(username)
                .issuer("qms-core")
                .issuedAt(Date.from(now))
                .expiration(Date.from(exp))
                .claim("roles", roles)
                .claim("stations", stationIds)
                .claim("facility", props.getFacility())
                .signWith(key)
                .compact();
        return new Issued(token, exp);
    }

    @SuppressWarnings("unchecked")
    public Optional<Actor> parse(String token) {
        try {
            Claims c = Jwts.parser().verifyWith(key).clock(() -> Date.from(Instant.now(clock))).build().parseSignedClaims(token).getPayload();
            List<String> roles = c.get("roles", List.class);
            List<String> stations = c.get("stations", List.class);
            return Optional.of(new Actor(Actor.Type.STAFF, c.getSubject(), null, null,
                    roles == null ? List.of() : roles, stations == null ? List.of() : stations, null));
        } catch (JwtException | IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
