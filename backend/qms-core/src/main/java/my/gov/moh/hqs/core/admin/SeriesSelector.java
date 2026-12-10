package my.gov.moh.hqs.core.admin;

import java.util.Collection;
import java.util.Comparator;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Chooses the ticket series for a patient at one issuing location (docs/spec/02 §8.2). Pure function.
 * Rules are evaluated by rank, first match wins: CATEGORY matches the visit's category, DEPARTMENT and REDIRECT match any
 * key of the department (station id, HIS code, department, names), DEFAULT always matches. A rule whose series is missing
 * or inactive is skipped.
 */
public final class SeriesSelector {

    /** The outcome: a series to number from, or a redirect message and no number. */
    public record Choice(TicketSeries series, TicketSeriesRule rule) {
        public boolean isRedirect() {
            return rule != null && rule.getKind() == TicketSeriesRule.Kind.REDIRECT;
        }
    }

    private SeriesSelector() {
    }

    public static Optional<Choice> choose(Collection<TicketSeriesRule> rules, Map<String, TicketSeries> seriesByCode, String category,
                                          Set<String> departmentKeys) {
        String cat = category == null ? CategoryPolicy.STANDARD : category.toUpperCase(java.util.Locale.ROOT);
        Set<String> dept = departmentKeys == null ? Set.of() : departmentKeys;
        return rules.stream()
                .filter(TicketSeriesRule::isActive)
                .sorted(Comparator.comparingInt(TicketSeriesRule::getRank).thenComparing(r -> r.getKind().ordinal()))
                .map(r -> match(r, seriesByCode, cat, dept))
                .flatMap(Optional::stream)
                .findFirst();
    }

    private static Optional<Choice> match(TicketSeriesRule r, Map<String, TicketSeries> seriesByCode, String category, Set<String> dept) {
        boolean hit = switch (r.getKind()) {
            case CATEGORY -> r.valueSet().contains(category);
            case DEPARTMENT, REDIRECT -> dept.stream().anyMatch(r.valueSet()::contains);
            case DEFAULT -> true;
        };
        if (!hit) {
            return Optional.empty();
        }
        if (r.getKind() == TicketSeriesRule.Kind.REDIRECT) {
            return Optional.of(new Choice(null, r));
        }
        TicketSeries s = seriesByCode.get(r.getSeriesCode());
        return s == null || !s.isActive() ? Optional.empty() : Optional.of(new Choice(s, r));
    }
}
