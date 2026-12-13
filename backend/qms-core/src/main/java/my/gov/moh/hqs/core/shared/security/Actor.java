package my.gov.moh.hqs.core.shared.security;

import java.util.List;

/**
 * Who is performing a request (spec/08 §2). For staff calls from the HIS, {@code id} is the service account and
 * {@code actingUser} / {@code actingLocation} come from the {@code X-Acting-User} / {@code X-Acting-Location} headers.
 */
public record Actor(Type type, String id, String actingUser, String actingLocation, List<String> roles, List<String> stationIds, String requestId) {

    public enum Type { STAFF, DEVICE, PATIENT_TOKEN, SYSTEM, HIS }

    public static Actor system() {
        return new Actor(Type.SYSTEM, "system", null, null, List.of(), List.of(), null);
    }

    /** A patient acting through the public API with a same-day token; {@code ref} is a short token reference for the audit trail. */
    public static Actor patient(String ref) {
        return new Actor(Type.PATIENT_TOKEN, "phone", null, null, List.of(), List.of(), ref);
    }

    public static Actor his(String controlId) {
        return new Actor(Type.HIS, "his-adapter", null, null, List.of(), List.of(), controlId);
    }

    public boolean hasRole(String role) {
        return roles != null && (roles.contains(role) || roles.contains("ADMIN"));
    }

    /** The user to attribute an action to: the acting HIS user when present, else the principal itself. */
    public String effectiveUser() {
        return actingUser != null && !actingUser.isBlank() ? actingUser : id;
    }

    /** Operate a station: ADMIN, or the station is in the token's list. An empty list grants nothing. */
    public boolean mayOperate(String stationId) {
        return hasRole("ADMIN") || (stationIds != null && stationIds.contains(stationId));
    }

    /** View a station's queue: whoever may operate it, plus MANAGEMENT (read-only dashboards). */
    public boolean mayView(String stationId) {
        return mayOperate(stationId) || (roles != null && roles.contains("MANAGEMENT"));
    }
}
