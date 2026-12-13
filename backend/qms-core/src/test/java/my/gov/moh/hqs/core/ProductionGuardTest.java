package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.security.ProductionGuardProbe;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Outside dev/test, qms-core must refuse development secrets, dev login, shared keys and an open CORS policy. */
class ProductionGuardTest {

    @Test
    void developmentSettingsAreRefused() {
        HqsProperties p = new HqsProperties();
        p.getSecurity().setJwtSecret("dev-only-change-me-dev-only-change-me-dev-only");
        p.getSecurity().setIntegrationKey("dev-integration-key");
        p.getSecurity().setDevLoginEnabled(true);
        p.getSecurity().setCorsAllowedOrigins(List.of("*"));
        List<String> problems = ProductionGuardProbe.problems(p);
        assertThat(problems).anyMatch(s -> s.contains("dev-login"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_JWT_SECRET"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_INTEGRATION_KEY"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_DERIVATION_KEY"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_FIELD_KEY"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_IPAYMENT_SECRET"));
        assertThat(problems).anyMatch(s -> s.contains("QMS_CORS_ORIGINS"));
    }

    @Test
    void aProperlyConfiguredProductionPasses() {
        HqsProperties p = new HqsProperties();
        p.getSecurity().setJwtSecret("Zq3v9mR2xT7kW1pL8sD4fG6hJ0nB5cY3uE2iO9aQ");
        p.getSecurity().setIntegrationKey("Kx81bQ2mW9rT4vZ7pL3sD6fG0hJ5nC");
        p.getSecurity().setDerivationKey("Dv7kQ2mW9rT4vZ1pL3sD6fG0hJ5nC8x");
        p.getSecurity().setFieldKey("Fk9mQ2xW9rT4vZ1pL3sD6fG0hJ5nC8y");
        p.getSecurity().setCorsAllowedOrigins(List.of("https://qms.hsi.moh.gov.my"));
        p.getPayment().setIpaymentSecret("Ip3kQ2mW9rT4vZ1pL3sD6fG0hJ5nC8z");
        assertThat(ProductionGuardProbe.problems(p)).isEmpty();
    }
}
