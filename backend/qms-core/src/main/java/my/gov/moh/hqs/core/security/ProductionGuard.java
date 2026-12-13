package my.gov.moh.hqs.core.security;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Hashing;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

/**
 * Refuses to run outside the {@code dev} and {@code test} profiles with development settings (docs/spec/08 §2, §8):
 * dev login, the published development secrets, missing dedicated keys or an open CORS policy stop the start-up with
 * one message listing every problem. Once the application is up it also disables any device that still carries one
 * of the development keys seeded by the Flyway migrations, so a migrated production database never accepts them.
 */
@Component
public class ProductionGuard implements InitializingBean {

    private static final Logger log = LoggerFactory.getLogger(ProductionGuard.class);

    /** Device keys seeded by V2, V4 and V16 for local development; never valid outside dev and test. */
    static final List<String> DEV_DEVICE_KEYS = List.of("dev-kiosk-1", "dev-tv-1", "dev-tv-2", "dev-tv-3", "dev-door-1", "dev-tv-lab");

    private final HqsProperties props;
    private final Environment env;
    private final AdminRepositories.Devices devices;

    public ProductionGuard(HqsProperties props, Environment env, AdminRepositories.Devices devices) {
        this.props = props;
        this.env = env;
        this.devices = devices;
    }

    private boolean development() {
        return env.acceptsProfiles(Profiles.of("dev", "test"));
    }

    @Override
    public void afterPropertiesSet() {
        if (development()) {
            return;
        }
        List<String> problems = problems(props);
        if (!problems.isEmpty()) {
            throw new IllegalStateException("qms-core refuses to start outside the dev/test profiles: " + String.join("; ", problems));
        }
    }

    /** Every development setting that must not reach UAT or production. */
    static List<String> problems(HqsProperties props) {
        HqsProperties.Security s = props.getSecurity();
        List<String> p = new ArrayList<>();
        if (s.isDevLoginEnabled()) {
            p.add("hqs.security.dev-login-enabled is true");
        }
        if (weak(s.getJwtSecret()) || s.getJwtSecret().length() < 32) {
            p.add("QMS_JWT_SECRET is missing, shorter than 32 characters or a development value");
        }
        if (weak(s.getIntegrationKey())) {
            p.add("QMS_INTEGRATION_KEY is missing or a development value");
        }
        if (weak(s.getDerivationKey()) || s.getDerivationKey().equals(s.getJwtSecret())) {
            p.add("QMS_DERIVATION_KEY (poster codes, family-group links) is missing, a development value or equal to the JWT secret");
        }
        if (weak(s.getFieldKey()) || s.getFieldKey().equals(s.getJwtSecret())) {
            p.add("QMS_FIELD_KEY (patient name and phone encryption) is missing, a development value or equal to the JWT secret");
        }
        if (weak(props.getPayment().getIpaymentSecret())) {
            p.add("QMS_IPAYMENT_SECRET is missing or a development value");
        }
        if (!s.getDeviceKeys().isEmpty()) {
            p.add("hqs.security.device-keys is set; devices are provisioned through the device registry (API-A06)");
        }
        if (s.getCorsAllowedOrigins().isEmpty() || s.getCorsAllowedOrigins().contains("*")) {
            p.add("QMS_CORS_ORIGINS must list the facility's web origins (no '*')");
        }
        if (s.getPushEndpointHosts().contains("*")) {
            p.add("hqs.security.push-endpoint-hosts must not contain '*'");
        }
        return p;
    }

    private static boolean weak(String v) {
        if (v == null || v.isBlank()) {
            return true;
        }
        String low = v.toLowerCase();
        return low.startsWith("dev-") || low.startsWith("dev_") || low.contains("change-me") || low.contains("changeme");
    }

    /** Outside dev and test, a device still holding a seeded development key gets an unusable random key hash. */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void disableDevelopmentDeviceKeys() {
        if (development()) {
            return;
        }
        SecureRandom random = new SecureRandom();
        for (String key : DEV_DEVICE_KEYS) {
            Optional<Device> d = devices.findByApiKeyHash(Hashing.sha256Hex(key));
            d.ifPresent(device -> {
                byte[] b = new byte[32];
                random.nextBytes(b);
                device.rotateKey(Hashing.sha256Hex(HexFormat.of().formatHex(b)), java.time.Instant.now());
                devices.save(device);
                log.warn("device {} carried a development key; key disabled, provision a new one through API-A06", device.getId());
            });
        }
    }
}
