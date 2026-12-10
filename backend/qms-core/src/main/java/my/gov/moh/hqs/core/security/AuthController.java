package my.gov.moh.hqs.core.security;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** API-S20 (dev login) and API-S18 (me). CAS exchange (API-S19) is added in the pilot. */
@RestController
@RequestMapping("/api/v1")
public class AuthController {

    private final JwtService jwt;
    private final HqsProperties props;

    public AuthController(JwtService jwt, HqsProperties props) {
        this.jwt = jwt;
        this.props = props;
    }

    public record DevLoginRequest(@NotBlank String username, List<String> roles, List<String> stationIds) {
    }

    public record TokenResponse(String accessToken, String tokenType, Instant expiresAt) {
    }

    @PostMapping("/auth/dev-login")
    public TokenResponse devLogin(@Valid @RequestBody DevLoginRequest req) {
        if (!props.getSecurity().isDevLoginEnabled()) {
            throw ApiException.notFound("dev login");
        }
        List<String> roles = req.roles() == null || req.roles().isEmpty() ? List.of("CLINIC", "PHARMACY", "COUNTER", "ADMIN") : req.roles();
        JwtService.Issued issued = jwt.issue(req.username(), roles, req.stationIds() == null ? List.of() : req.stationIds());
        return new TokenResponse(issued.token(), "Bearer", issued.expiresAt());
    }

    @GetMapping("/staff/me")
    public Map<String, Object> me(Actor actor) {
        return Map.of(
                "user_id", actor.id(),
                "roles", actor.roles(),
                "station_ids", actor.stationIds(),
                "facility", props.getFacility(),
                "acting_user", actor.actingUser() == null ? "" : actor.actingUser(),
                "acting_location", actor.actingLocation() == null ? "" : actor.actingLocation());
    }
}
