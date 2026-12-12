package my.gov.moh.hqs.core.lab;

import java.math.BigDecimal;
import java.time.LocalTime;

/** Pure lab queue rules, unit-testable with a fixed time. */
public final class LabRules {

    /** FASTING_PRIORITY_UNTIL default: fasting patients are drawn first until 10:00 local time. */
    public static final LocalTime FASTING_PRIORITY_UNTIL = LocalTime.of(10, 0);

    private LabRules() {
    }

    /**
     * The weight of a waiting lab entry: a fasting patient before the cut-off weighs like a priority category (the
     * higher of the two); otherwise, and after the cut-off, the entry's own category weight.
     */
    public static BigDecimal weight(boolean fasting, LocalTime now, LocalTime until, BigDecimal categoryWeight, BigDecimal priorityWeight) {
        if (fasting && until != null && now.isBefore(until) && priorityWeight != null && priorityWeight.compareTo(categoryWeight) > 0) {
            return priorityWeight;
        }
        return categoryWeight;
    }
}
