package my.gov.moh.hqs.core.security;

import my.gov.moh.hqs.core.shared.config.HqsProperties;

import java.util.List;

/** Test access to {@link ProductionGuard#problems}; keeps the guard's rule list in one place. */
public final class ProductionGuardProbe {

    private ProductionGuardProbe() {
    }

    public static List<String> problems(HqsProperties props) {
        return ProductionGuard.problems(props);
    }
}
