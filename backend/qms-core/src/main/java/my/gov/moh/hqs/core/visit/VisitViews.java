package my.gov.moh.hqs.core.visit;

import java.util.List;
import java.util.UUID;

/** Read models of the visit module shared by the API and payment modules. */
public final class VisitViews {

    private VisitViews() {
    }

    /**
     * REQ-62: the family group a visit belongs to, for the kiosk slip, the tracker and the phone check-in.
     * {@code max} is {@link VisitService#GROUP_MAX}.
     */
    public record GroupView(UUID groupId, int size, int max, List<GroupMember> members) {
    }

    /**
     * One member of the group. {@code status} is the visit status (CHECKED_IN, IN_PROGRESS, COMPLETED …). The tracker
     * token is present only on API-P20, read with the registering patient's own token; never for a companion link.
     */
    public record GroupMember(UUID visitId, String ticket, String status, String trackerToken, boolean current) {
    }
}
