package my.gov.moh.hqs.client;

import java.util.List;

/** The acting staff member, as the HIS session knows them (spec/08 §2). */
public class StaffContext {

    private final String userId;
    private final String location;
    private final String language;
    private final List<String> roles;

    public StaffContext(String userId, String location, String language, List<String> roles) {
        if (userId == null || userId.isEmpty()) {
            throw new IllegalArgumentException("userId (HIS uid_userid) is required for audit");
        }
        this.userId = userId;
        this.location = location;
        this.language = language;
        this.roles = roles;
    }

    /** HIS {@code userid.uid_userid}, equal to the CAS username. */
    public String getUserId() {
        return userId;
    }

    /** HIS session {@code sessionLocation}: the room or counter resolved from the login machine. */
    public String getLocation() {
        return location;
    }

    public String getLanguage() {
        return language;
    }

    public List<String> getRoles() {
        return roles;
    }
}
