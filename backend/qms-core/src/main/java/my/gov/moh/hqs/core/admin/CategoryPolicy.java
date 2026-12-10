package my.gov.moh.hqs.core.admin;

import java.util.Collection;
import java.util.Comparator;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Derives a visit's priority category from configured category rules (REQ-18, docs/spec/02 §8.5). Pure function.
 * <p>
 * Categories are tried in {@code rank} order; the first whose criteria all hold wins. Criteria a category can have:
 * {@code min_age} (with {@code citizen_only}), {@code his_flag} (a HIS patient flag such as OKU or PENSIONER), and
 * {@code declarable} (the patient declared it at the kiosk or counter, e.g. blood donor). A category with none of these,
 * such as STANDARD or URGENT, is never derived. Unknown nationality counts as citizen; the counter checks the IC.
 */
public final class CategoryPolicy {

    public static final String STANDARD = "STANDARD";

    private CategoryPolicy() {
    }

    public static String derive(Collection<PriorityCategory> categories, Integer age, String nationality, Set<String> hisFlags, Set<String> declared) {
        Set<String> flags = upper(hisFlags);
        Set<String> decl = upper(declared);
        boolean citizen = nationality == null || nationality.isBlank() || "MYS".equalsIgnoreCase(nationality.trim()) || "MY".equalsIgnoreCase(nationality.trim());
        return categories.stream()
                .filter(PriorityCategory::isActive)
                .sorted(Comparator.comparingInt(PriorityCategory::getRank).thenComparing(PriorityCategory::code))
                .filter(c -> matches(c, age, citizen, flags, decl))
                .map(PriorityCategory::code)
                .findFirst()
                .orElse(STANDARD);
    }

    static boolean matches(PriorityCategory c, Integer age, boolean citizen, Set<String> flags, Set<String> declared) {
        boolean hasAge = c.getMinAge() != null;
        boolean hasFlag = c.getHisFlag() != null;
        if (!hasAge && !hasFlag && !c.isDeclarable()) {
            return false;
        }
        if (hasAge && (age == null || age < c.getMinAge() || (c.isCitizenOnly() && !citizen))) {
            return false;
        }
        if (hasFlag || c.isDeclarable()) {
            boolean byFlag = hasFlag && flags.contains(c.getHisFlag().toUpperCase(Locale.ROOT));
            boolean byDeclaration = c.isDeclarable() && declared.contains(c.code().toUpperCase(Locale.ROOT));
            if (!byFlag && !byDeclaration && (hasFlag || !hasAge)) {
                return false;
            }
        }
        return true;
    }

    private static Set<String> upper(Set<String> s) {
        return s == null ? Set.of() : s.stream().filter(v -> v != null && !v.isBlank()).map(v -> v.trim().toUpperCase(Locale.ROOT)).collect(Collectors.toSet());
    }
}
