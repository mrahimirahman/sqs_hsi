package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/** API-D09: a kiosk, TV, door display or edge node reports itself every minute; the monitor shows it online for 90 s after. */
@RestController
@RequestMapping("/api/v1/device")
public class DeviceHeartbeatController {

    private final AdminRepositories.Devices devices;
    private final Clock clock;

    public DeviceHeartbeatController(AdminRepositories.Devices devices, Clock clock) {
        this.devices = devices;
        this.clock = clock;
    }

    public record HeartbeatRequest(String version, Instant onlineSince, List<String> errors) {
    }

    @PostMapping("/heartbeat")
    @Transactional
    public Map<String, Object> heartbeat(@RequestBody(required = false) HeartbeatRequest req, Actor actor) {
        if (actor == null || actor.type() != Actor.Type.DEVICE) {
            throw ApiException.forbidden("Device key required");
        }
        Device d = devices.findById(actor.id()).orElseThrow(() -> ApiException.notFound("device"));
        Instant now = Instant.now(clock);
        d.heartbeat(req == null ? null : req.version(), req == null ? null : req.onlineSince(), req == null ? null : req.errors(), now);
        return Map.of("device_id", d.getId(), "server_time", now, "status", d.getStatus(), "heartbeat_every_sec", 60);
    }
}
