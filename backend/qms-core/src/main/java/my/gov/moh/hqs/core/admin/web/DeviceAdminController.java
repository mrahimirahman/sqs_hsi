package my.gov.moh.hqs.core.admin.web;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.security.Hashing;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * API-A06: the device registry (docs/spec/08 §2). A device's key is shown once, when it is created or rotated; the
 * registry stores only its hash. "Online" means a heartbeat (API-D09) or any authenticated call in the last 90 seconds.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class DeviceAdminController {

    public static final Duration ONLINE_WINDOW = Duration.ofSeconds(90);

    private final AdminRepositories.Devices devices;
    private final AuditService audit;
    private final HqsProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public DeviceAdminController(AdminRepositories.Devices devices, AuditService audit, HqsProperties props, Clock clock) {
        this.devices = devices;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
    }

    public record DeviceView(String id, String kind, String label, List<String> stationIds, String servicePointId, String locationCode, String allowedIp,
                             String status, boolean online, Instant lastSeenAt, Instant heartbeatAt, Instant onlineSince, String version, String lastErrors) {
    }

    public record DeviceRequest(String id, String kind, String label, List<String> stationIds, String servicePointId, String locationCode, String allowedIp,
                                String status) {
    }

    @GetMapping("/devices")
    public List<DeviceView> list(Actor actor) {
        Instant now = Instant.now(clock);
        return devices.findAll().stream().sorted(Comparator.comparing(Device::getKind).thenComparing(Device::getId)).map(d -> view(d, now)).toList();
    }

    /** Creates a device and answers its key once. */
    @PostMapping("/devices")
    @Transactional
    public ResponseEntity<Map<String, Object>> create(@RequestBody DeviceRequest req, Actor actor) {
        requireAdmin(actor);
        if (req.id() == null || !req.id().matches("[a-z0-9][a-z0-9-]{1,39}")) {
            throw ApiException.validation("id must be 2-40 lower-case letters, digits or dashes");
        }
        if (devices.existsById(req.id())) {
            throw ApiException.conflict("DEVICE_EXISTS", "Device " + req.id() + " already exists");
        }
        Device.Kind kind = parseKind(req.kind());
        if (req.label() == null || req.label().isBlank()) {
            throw ApiException.validation("label is required");
        }
        String key = newKey(kind);
        Instant now = Instant.now(clock);
        Device d = new Device(req.id(), props.getFacility(), kind, req.label().trim(), Hashing.sha256Hex(key), now);
        apply(d, req, now);
        devices.save(d);
        audit.record(actor, "device.create", "device", d.getId(), null, Map.of("kind", kind.name(), "label", d.getLabel()));
        Map<String, Object> body = new HashMap<>();
        body.put("device", view(d, now));
        body.put("api_key", key);
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @PutMapping("/devices/{id}")
    @Transactional
    public DeviceView update(@PathVariable String id, @RequestBody DeviceRequest req, Actor actor) {
        requireAdmin(actor);
        Device d = devices.findById(id).orElseThrow(() -> ApiException.notFound("device " + id));
        Instant now = Instant.now(clock);
        Map<String, Object> before = Map.of("label", d.getLabel(), "status", d.getStatus(), "stations", d.stationIdList());
        apply(d, req, now);
        audit.record(actor, "device.update", "device", d.getId(), before, Map.of("label", d.getLabel(), "status", d.getStatus(), "stations", d.stationIdList()));
        return view(d, now);
    }

    /** The old key stops working at once; the new one is shown once. */
    @PostMapping("/devices/{id}/rotate-key")
    @Transactional
    public Map<String, Object> rotateKey(@PathVariable String id, Actor actor) {
        requireAdmin(actor);
        Device d = devices.findById(id).orElseThrow(() -> ApiException.notFound("device " + id));
        String key = newKey(d.getKind());
        d.rotateKey(Hashing.sha256Hex(key), Instant.now(clock));
        audit.record(actor, "device.rotate_key", "device", d.getId(), null, Map.of());
        return Map.of("device_id", d.getId(), "api_key", key);
    }

    private void apply(Device d, DeviceRequest req, Instant now) {
        if (req.label() != null && !req.label().isBlank()) {
            d.setLabel(req.label().trim());
        }
        if (req.stationIds() != null) {
            d.setStationIds(String.join(",", req.stationIds()));
        }
        if (req.servicePointId() != null) {
            d.setServicePointId(req.servicePointId().isBlank() ? null : req.servicePointId().trim());
        }
        if (req.locationCode() != null) {
            d.setLocationCode(req.locationCode().isBlank() ? null : req.locationCode().trim().toUpperCase(Locale.ROOT));
        }
        if (req.allowedIp() != null) {
            d.setAllowedIp(req.allowedIp().isBlank() ? null : req.allowedIp().trim());
        }
        if (req.status() != null) {
            String status = req.status().trim().toUpperCase(Locale.ROOT);
            if (!status.equals("ACTIVE") && !status.equals("DISABLED")) {
                throw ApiException.validation("status must be ACTIVE or DISABLED");
            }
            d.setStatus(status);
        }
        d.touch(now);
    }

    private String newKey(Device.Kind kind) {
        byte[] bytes = new byte[24];
        random.nextBytes(bytes);
        return kind.name().toLowerCase(Locale.ROOT) + "_" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static Device.Kind parseKind(String kind) {
        try {
            return Device.Kind.valueOf(kind == null ? "" : kind.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw ApiException.validation("kind must be one of KIOSK, TV, DOOR, EDGE");
        }
    }

    private static void requireAdmin(Actor actor) {
        if (!actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("ADMIN role required");
        }
    }

    static DeviceView view(Device d, Instant now) {
        Instant last = d.getHeartbeatAt() != null && (d.getLastSeenAt() == null || d.getHeartbeatAt().isAfter(d.getLastSeenAt())) ? d.getHeartbeatAt() : d.getLastSeenAt();
        boolean online = d.isActive() && last != null && Duration.between(last, now).compareTo(ONLINE_WINDOW) <= 0;
        return new DeviceView(d.getId(), d.getKind().name(), d.getLabel(), d.stationIdList(), d.getServicePointId(), d.getLocationCode(), d.getAllowedIp(),
                d.getStatus(), online, d.getLastSeenAt(), d.getHeartbeatAt(), d.getOnlineSince(), d.getVersion(), d.getLastErrors());
    }
}
