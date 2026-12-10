package my.gov.moh.hqs.core.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.shared.security.Actor;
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

    public AuthFilter(JwtService jwt, AdminRepositories.Devices devices, Clock clock) {
        this.jwt = jwt;
        this.devices = devices;
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        String requestId = Optional.ofNullable(req.getHeader("X-Request-Id")).orElse(UUID.randomUUID().toString());
        res.setHeader("X-Request-Id", requestId);
        Actor actor = null;
        String auth = req.getHeader("Authorization");
        if (auth != null && auth.startsWith("Bearer ")) {
            actor = jwt.parse(auth.substring(7)).map(a -> new Actor(a.type(), a.id(),
                    blankToNull(req.getHeader("X-Acting-User")), blankToNull(req.getHeader("X-Acting-Location")),
                    a.roles(), a.stationIds(), requestId)).orElse(null);
        }
        String deviceKey = req.getHeader("X-Device-Key");
        if (actor == null && deviceKey != null && !deviceKey.isBlank()) {
            Optional<Device> device = devices.findByApiKeyHash(Hashing.sha256Hex(deviceKey)).filter(Device::isActive);
            if (device.isPresent()) {
                Device d = device.get();
                d.seen(Instant.now(clock));
                devices.save(d);
                List<String> stations = new ArrayList<>(d.stationIdList());
                actor = new Actor(Actor.Type.DEVICE, d.getId(), null, d.getServicePointId(), List.of("DEVICE", d.getKind().name()), stations, requestId);
            }
        }
        if (actor != null) {
            SecurityContextHolder.getContext().setAuthentication(new ActorAuthentication(actor));
        }
        try {
            chain.doFilter(req, res);
        } finally {
            SecurityContextHolder.clearContext();
        }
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
