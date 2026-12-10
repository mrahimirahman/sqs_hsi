package my.gov.moh.hqs.core.admin;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Category derivation and series selection with HSI's card as configuration (docs/spec/02 §8, REQ-38). No database. */
class NumberingRulesTest {

    private static PriorityCategory cat(String code, int rank, Integer minAge, boolean citizenOnly, String hisFlag, boolean declarable) {
        PriorityCategory c = new PriorityCategory("HSI", code);
        c.update(BigDecimal.ONE, "TEST", minAge, citizenOnly, hisFlag, declarable, false, rank, code, code, true);
        return c;
    }

    private static final List<PriorityCategory> CATS = List.of(
            cat("STANDARD", 999, null, false, null, false),
            cat("URGENT", 0, null, false, null, false),
            cat("OKU", 10, null, false, "OKU", false),
            cat("ELDERLY", 20, 60, true, null, false),
            cat("PENSIONER", 30, null, false, "PENSIONER", false),
            cat("BLOOD_DONOR", 40, null, false, "BLOOD_DONOR", true),
            cat("PREGNANT", 50, null, false, "PREGNANT", false));

    @Test
    void elderlyNeedsAgeAndCitizenship() {
        assertThat(CategoryPolicy.derive(CATS, 68, "MYS", Set.of(), Set.of())).isEqualTo("ELDERLY");
        assertThat(CategoryPolicy.derive(CATS, 68, null, Set.of(), Set.of())).as("unknown nationality: the counter checks the IC").isEqualTo("ELDERLY");
        assertThat(CategoryPolicy.derive(CATS, 66, "GBR", Set.of(), Set.of())).isEqualTo("STANDARD");
        assertThat(CategoryPolicy.derive(CATS, 59, "MYS", Set.of(), Set.of())).isEqualTo("STANDARD");
    }

    @Test
    void rankDecidesBetweenSeveralCategoriesAndUrgentIsNeverDerived() {
        assertThat(CategoryPolicy.derive(CATS, 70, "MYS", Set.of("OKU"), Set.of())).isEqualTo("OKU");
        assertThat(CategoryPolicy.derive(CATS, 57, "MYS", Set.of("PENSIONER"), Set.of())).isEqualTo("PENSIONER");
        assertThat(CategoryPolicy.derive(CATS, 30, "MYS", Set.of(), Set.of("URGENT"))).isEqualTo("STANDARD");
    }

    @Test
    void blood_donorComesFromADeclarationOrAFlag() {
        assertThat(CategoryPolicy.derive(CATS, 30, "MYS", Set.of(), Set.of("blood_donor"))).isEqualTo("BLOOD_DONOR");
        assertThat(CategoryPolicy.derive(CATS, 30, "MYS", Set.of("BLOOD_DONOR"), Set.of())).isEqualTo("BLOOD_DONOR");
        assertThat(CategoryPolicy.derive(CATS, 30, "MYS", Set.of(), Set.of("OKU"))).as("OKU cannot be self-declared").isEqualTo("STANDARD");
    }

    private static TicketSeries series(String code, TicketSeries.Ordering ordering) {
        TicketSeries s = new TicketSeries("HSI", code);
        s.update("REG-MAIN", "Pangkal " + code, "Series " + code, null, null, 4, ordering, true, 0);
        return s;
    }

    private static TicketSeriesRule rule(TicketSeriesRule.Kind kind, String series, int rank, String... values) {
        TicketSeriesRule r = new TicketSeriesRule("HSI", "REG-MAIN");
        r.update("REG-MAIN", kind, series, List.of(values), rank, "msg", "msg", true, null);
        return r;
    }

    private static final Map<String, TicketSeries> SERIES = Map.of(
            "A", series("A", TicketSeries.Ordering.WEIGHTED), "B", series("B", TicketSeries.Ordering.WEIGHTED), "C", series("C", TicketSeries.Ordering.FIFO));

    private static final List<TicketSeriesRule> RULES = List.of(
            rule(TicketSeriesRule.Kind.DEFAULT, "A", 90),
            rule(TicketSeriesRule.Kind.DEPARTMENT, "B", 30, "CLN-MED", "Medicine", "O&G"),
            rule(TicketSeriesRule.Kind.DEPARTMENT, "A", 30, "CLN-ORT", "ortho"),
            rule(TicketSeriesRule.Kind.REDIRECT, null, 20, "DENTAL"),
            rule(TicketSeriesRule.Kind.CATEGORY, "C", 10, "ELDERLY", "OKU", "PENSIONER", "BLOOD_DONOR"));

    private static String pick(String category, String... dept) {
        return SeriesSelector.choose(RULES, SERIES, category, Set.of(dept)).map(c -> c.isRedirect() ? "REDIRECT" : c.series().code()).orElse("none");
    }

    @Test
    void hsiCardCategoryFirstThenDepartmentThenDefault() {
        assertThat(pick("ELDERLY", "CLN-ORT")).as("a senior with an ortho appointment takes C, not A").isEqualTo("C");
        assertThat(pick("STANDARD", "CLN-ORT")).isEqualTo("A");
        assertThat(pick("STANDARD", "ORTHO")).as("values match case-insensitively").isEqualTo("A");
        assertThat(pick("STANDARD", "MEDICINE")).isEqualTo("B");
        assertThat(pick("STANDARD", "DENTAL")).isEqualTo("REDIRECT");
        assertThat(pick("STANDARD")).as("walk-in without a department").isEqualTo("A");
        assertThat(pick("PREGNANT", "CLN-MED")).as("pregnant is not a registration priority at HSI").isEqualTo("B");
    }

    @Test
    void ruleWithAnInactiveSeriesIsSkipped() {
        TicketSeries c = series("C", TicketSeries.Ordering.FIFO);
        c.update("REG-MAIN", "x", "x", null, null, 4, TicketSeries.Ordering.FIFO, false, 0);
        Map<String, TicketSeries> m = Map.of("A", SERIES.get("A"), "B", SERIES.get("B"), "C", c);
        assertThat(SeriesSelector.choose(RULES, m, "ELDERLY", Set.of("CLN-MED")).orElseThrow().series().code()).isEqualTo("B");
    }
}
