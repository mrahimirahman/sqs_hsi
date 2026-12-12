package my.gov.moh.hqs.core.lab;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;

class LabRulesTest {

    private static final BigDecimal ONE = BigDecimal.ONE;
    private static final BigDecimal TWO = new BigDecimal("2.0");
    private static final BigDecimal THREE = new BigDecimal("3.0");

    @Test
    void fastingWeighsLikePriorityBeforeTheCutOff() {
        assertThat(LabRules.weight(true, LocalTime.of(9, 59), LabRules.FASTING_PRIORITY_UNTIL, ONE, TWO)).isEqualByComparingTo(TWO);
    }

    @Test
    void fastingEndsAtTheCutOff() {
        assertThat(LabRules.weight(true, LocalTime.of(10, 0), LabRules.FASTING_PRIORITY_UNTIL, ONE, TWO)).isEqualByComparingTo(ONE);
        assertThat(LabRules.weight(true, LocalTime.of(14, 30), LabRules.FASTING_PRIORITY_UNTIL, ONE, TWO)).isEqualByComparingTo(ONE);
    }

    @Test
    void notFastingKeepsItsCategoryWeight() {
        assertThat(LabRules.weight(false, LocalTime.of(8, 0), LabRules.FASTING_PRIORITY_UNTIL, ONE, TWO)).isEqualByComparingTo(ONE);
    }

    @Test
    void aHeavierCategoryIsNeverLowered() {
        assertThat(LabRules.weight(true, LocalTime.of(8, 0), LabRules.FASTING_PRIORITY_UNTIL, THREE, TWO)).isEqualByComparingTo(THREE);
    }
}
