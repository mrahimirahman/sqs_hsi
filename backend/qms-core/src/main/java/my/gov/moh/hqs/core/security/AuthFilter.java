package my.gov.moh.hqs.core.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hashing;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Resolves the caller: a staff JWT (plus {@code X-Acting-User} / {@code X-Acting-Location} from the HIS), or a
 * device key. Patient tokens are path parameters resolved by the visit module. Unauthenticated requests pass
 * through and are rejected by the authorization rules.
 */
@Component
public class AuthFilter extends OncePerRequestFilter {

    private final JwtService jwt;
    private final AdminRepositories.Devices devices;
    private final Clock clock;
    private final HqsProperties props;

    public AuthFilter(JwtService jwt, AdminRepositories.Devices devices, Clock clock, HqsProperties props) {
        this.jwt = jwt;
        this.devices = devices;
        this.clock = clock;
        this.props = props;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        // accept a caller's request id only in a safe shape (no log forging); otherwise mint one
        String requestId = Optional.ofNullable(req.getHeader("X-Request-Id")).filter(v -> v.matches("[A-Za-z0-9-]{1,64}"))
                .orElse(UUID.randomUUID().toString());
        res.setHeader("X-Request-Id", requestId);
        org.slf4j.MDC.put("request_id", requestId);
        Actor actor = null;
        String auth = req.getHeader("Authorization");
        if (auth != null && auth.startsWith("Bearer ")) {
            actor = jwt.parse(auth.substring(7)).map(a -> new Actor(a.type(), a.id(),
                    actingUser(a, blankToNull(req.getHeader("X-Acting-User"))), blankToNull(req.getHeader("X-Acting-Location")),
                    a.roles(), a.stationIds(), requestId)).orElse(null);
        }
        String deviceKey = req.getHeader("X-Device-Key");
        if (actor == null && deviceKey != null && !deviceKey.isBlank()) {
            Optional<Device> device = devices.findByApiKeyHash(Hashing.sha256Hex(deviceKey)).filter(Device::isActive)
                    .filter(d -> allowedFrom(d, req)); // a device bound to an address answers only from there (docs/spec/08 §2)
            if (device.isPresent()) {
                Device d = device.get();
                Instant now = Instant.now(clock);
                if (d.getLastSeenAt() == null || d.getLastSeenAt().isBefore(now.minusSeconds(60))) {
                    d.seen(now); // at most one write a minute per device, not one per request
                    devices.save(d);
                }
                List<String> stations = new ArrayList<>(d.stationIdList());
                actor = new Actor(Actor.Type.DEVICE, d.getId(), null, d.getServicePointId(), List.of("DEVICE", d.getKind().name()), stations, requestId);
            }
        }
        // the notification-worker (and later the HIS adapter's REST calls) present the shared integration key
        String integrationKey = req.getHeader("X-Integration-Key");
        String expected = props.getSecurity().getIntegrationKey();
        if (actor == null && integrationKey != null && expected != null && !expected.isBlank()
                && java.security.MessageDigest.isEqual(integrationKey.getBytes(java.nio.charset.StandardCharsets.UTF_8), expected.getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            actor = new Actor(Actor.Type.HIS, "integration", null, null, List.of("INTEGRATION"), List.of(), requestId);
        }
        if (actor != null) {
            SecurityContextHolder.getContext().setAuthentication(new ActorAuthentication(actor));
        }
        try {
            chain.doFilter(req, res);
        } finally {
            SecurityContextHolder.clearContext();
            org.slf4j.MDC.remove("request_id");
        }
    }

    /**
     * The HIS service account acts for its signed-in user (X-Acting-User, docs/spec/08 §2). An ordinary staff token may
     * only name itself, so nobody can attribute an action to a colleague in the audit trail.
     */
    static String actingUser(Actor tokenActor, String header) {
        if (header == null) {
            return null;
        }
        boolean service = tokenActor.roles() != null && tokenActor.roles().contains("HIS_SERVICE");
        return service || header.equals(tokenActor.id()) ? header : null;
    }

    private static boolean allowedFrom(Device d, HttpServletRequest req) {
        String allowed = d.getAllowedIp();
        return allowed == null || allowed.isBlank() || allowed.trim().equals(my.gov.moh.hqs.core.shared.web.ClientIp.of(req));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    /** Spring Security authentication wrapping an {@link Actor}; authorities are the roles plus the actor type. */
    public static class ActorAuthentication extends AbstractAuthenticationToken {
        private final Actor actor;

        public ActorAuthentication(Actor actor) {
            super(authorities(actor));
            this.actor = actor;
            setAuthenticated(true);
        }

        private static List<GrantedAuthority> authorities(Actor actor) {
            List<GrantedAuthority> list = new ArrayList<>();
            list.add(new SimpleGrantedAuthority("TYPE_" + actor.type().name()));
            for (String r : actor.roles()) {
                list.add(new SimpleGrantedAuthority("ROLE_" + r));
            }
            return list;
        }

        @Override
        public Object getCredentials() {
            return "";
        }

        @Override
        public Object getPrincipal() {
            return actor;
        }

        public Actor actor() {
            return actor;
        }
    }
}
