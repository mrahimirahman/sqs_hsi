package my.gov.moh.hqs.core.admin;

import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Device heartbeat (API-D09) as Prometheus metrics for the Grafana "Devices" row: {@code qms_devices{kind,state}} counts
 * active devices online and offline per kind, {@code qms_device_up{device,kind,label}} is 1 or 0 per active device.
 * Same online rule as the registry (API-A06): {@link Device#isOnline(Instant)}.
 */
@Component
public class DeviceMetrics {

    private static final Logger log = LoggerFactory.getLogger(DeviceMetrics.class);

    private final AdminRepositories.Devices devices;
    private final HqsProperties props;
    private final Clock clock;
    private final MeterRegistry meters;

    private final Map<String, AtomicInteger> counts = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> up = new ConcurrentHashMap<>();
    private final Map<String, Gauge> upGauges = new ConcurrentHashMap<>();

    public DeviceMetrics(AdminRepositories.Devices devices, HqsProperties props, Clock clock, MeterRegistry meters) {
        this.devices = devices;
        this.props = props;
        this.clock = clock;
        this.meters = meters;
        for (Device.Kind kind : Device.Kind.values()) {
            count(kind, "online");
            count(kind, "offline");
        }
    }

    @Scheduled(fixedDelayString = "${hqs.devices.metrics-interval:PT30S}", initialDelayString = "${hqs.devices.metrics-initial-delay:PT10S}")
    public void tick() {
        try {
            refresh();
        } catch (RuntimeException ex) {
            log.warn("device metrics refresh failed: {}", ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public synchronized void refresh() {
        Instant now = Instant.now(clock);
        List<Device> active = devices.findAll().stream()
                .filter(d -> props.getFacility().equals(d.getFacilityCode()) && d.isActive())
                .toList();
        Map<String, Integer> tally = new HashMap<>();
        Set<String> seen = new HashSet<>();
        for (Device d : active) {
            boolean online = d.isOnline(now);
            tally.merge(d.getKind() + "/" + (online ? "online" : "offline"), 1, Integer::sum);
            upGauge(d).set(online ? 1 : 0);
            seen.add(d.getId());
        }
        for (Device.Kind kind : Device.Kind.values()) {
            count(kind, "online").set(tally.getOrDefault(kind + "/online", 0));
            count(kind, "offline").set(tally.getOrDefault(kind + "/offline", 0));
        }
        // revoked or deleted devices drop out of the per-device series
        for (String id : Set.copyOf(upGauges.keySet())) {
            if (!seen.contains(id)) {
                meters.remove(upGauges.remove(id));
                up.remove(id);
            }
        }
    }

    private AtomicInteger count(Device.Kind kind, String state) {
        return counts.computeIfAbsent(kind + "/" + state, key -> {
            AtomicInteger value = new AtomicInteger();
            Gauge.builder("qms.devices", value, AtomicInteger::get)
                    .description("Active devices by kind and heartbeat state")
                    .tag("kind", kind.name()).tag("state", state)
                    .register(meters);
            return value;
        });
    }

    private AtomicInteger upGauge(Device d) {
        AtomicInteger value = up.get(d.getId());
        if (value == null) {
            value = new AtomicInteger();
            Gauge gauge = Gauge.builder("qms.device.up", value, AtomicInteger::get)
                    .description("1 when the device sent a heartbeat or call within the online window")
                    .tag("device", d.getId()).tag("kind", d.getKind().name()).tag("label", d.getLabel())
                    .register(meters);
            up.put(d.getId(), value);
            upGauges.put(d.getId(), gauge);
        }
        return value;
    }
}
