package my.gov.moh.hqs.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.yaml.snakeyaml.Yaml;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Contract check: every operation in qms-api's openapi.yaml is implemented by a controller (plan/04 §2 "contract" stage). */
@SpringBootTest
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class OpenApiContractIT {

    @Autowired @org.springframework.beans.factory.annotation.Qualifier("requestMappingHandlerMapping")
    RequestMappingHandlerMapping mappings;

    @Test
    @SuppressWarnings("unchecked")
    void everyDocumentedOperationIsImplemented() throws Exception {
        Map<String, Object> doc;
        try (InputStream in = new ClassPathResource("openapi.yaml").getInputStream()) {
            doc = new Yaml().load(in);
        }
        Map<String, Object> paths = (Map<String, Object>) doc.get("paths");
        Set<String> implemented = new HashSet<>();
        for (RequestMappingInfo info : mappings.getHandlerMethods().keySet()) {
            Set<String> patterns = info.getPathPatternsCondition() == null ? Set.of() : info.getPathPatternsCondition().getPatternValues();
            for (String p : patterns) {
                if (info.getMethodsCondition().getMethods().isEmpty()) {
                    implemented.add("ANY " + p);
                }
                info.getMethodsCondition().getMethods().forEach(m -> implemented.add(m.name() + " " + p));
            }
        }
        List<String> missing = new ArrayList<>();
        for (Map.Entry<String, Object> path : paths.entrySet()) {
            Map<String, Object> ops = (Map<String, Object>) path.getValue();
            for (String method : ops.keySet()) {
                if (!List.of("get", "post", "put", "delete", "patch").contains(method)) {
                    continue;
                }
                String key = method.toUpperCase() + " /api/v1" + path.getKey();
                if (!implemented.contains(key) && !implemented.contains("ANY /api/v1" + path.getKey())) {
                    missing.add(key);
                }
            }
        }
        assertThat(missing).as("documented operations without a controller mapping").isEmpty();
    }
}
