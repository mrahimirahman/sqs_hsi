package my.gov.moh.hqs.core.shared.web;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The caller's address for per-address throttles (docs/spec/08 §3). With {@code server.forward-headers-strategy: native}
 * Tomcat's RemoteIpValve has already resolved it: it walks X-Forwarded-For from the right and stops at the first
 * address that is not a trusted (private-network) proxy, so entries a client invents in front are ignored.
 */
public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest http) {
        return http.getRemoteAddr();
    }
}
