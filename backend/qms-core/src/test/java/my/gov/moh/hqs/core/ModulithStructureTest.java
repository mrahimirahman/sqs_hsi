package my.gov.moh.hqs.core;

import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;

/** T-02: module boundaries hold (no cycles, only public types used across modules). */
class ModulithStructureTest {

    @Test
    void modulesAreWellFormed() {
        ApplicationModules modules = ApplicationModules.of(QmsCoreApplication.class);
        modules.forEach(m -> System.out.println("module: " + m.getDisplayName()));
        modules.verify();
    }
}
