package my.gov.moh.hqs.core.shared.web;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The caller's address for per-address throttles (docs/spec/08 §3). Behind the frontend nginx, which appends the
 * address it saw with {@code $proxy_add_x_forwarded_for}, only the last X-Forwarded-For entry is trustworthy: anything
 * before it was sent by the client and can be changed on every request. Without the header (direct calls, tests) the
 * socket address is used.
 */
public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest http) {
        String fwd = http.getHeader("X-Forwarded-For");
        if (fwd != null && !fwd.isBlank()) {
            String[] parts = fwd.split(",");
            String last = parts[parts.length - 1].trim();
            if (!last.isEmpty()) {
                return last;
            }
        }
        return http.getRemoteAddr();
    }
}
