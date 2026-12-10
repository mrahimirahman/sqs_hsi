package my.gov.moh.hqs.core.display.web;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Device;
import my.gov.moh.hqs.core.display.DisplayQueries;
import my.gov.moh.hqs.core.display.SseHub;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

/** SSE streams API-P04, API-D04, API-D06, API-S02 and the polling snapshots API-D05, API-D07. */
@RestController
@RequestMapping("/api/v1")
public class StreamController {

    private final SseHub hub;
    private final DisplayQueries displays;
    private final TokenService tokens;
    private final AdminRepositories.Devices devices;

    public StreamController(SseHub hub, DisplayQueries displays, TokenService tokens, AdminRepositories.Devices devices) {
        this.hub = hub;
        this.displays = displays;
        this.tokens = tokens;
        this.devices = devices;
    }

    @GetMapping(value = "/public/visits/{token}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter tracker(@PathVariable String token, @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        PatientToken t = tokens.resolve(token);
        if (t.getScope() != PatientToken.Scope.VISIT) {
            throw ApiException.validation("Not a visit token");
        }
        return hub.forVisit(t.getVisitId(), parse(lastEventId));
    }

    @GetMapping(value = "/staff/stations/{stationId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter staff(@PathVariable String stationId, Actor actor, @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        if (!actor.mayOperate(stationId)) {
            throw ApiException.forbidden("Not allowed to view station " + stationId);
        }
        return hub.forStation(stationId, SseHub.Audience.STAFF, parse(lastEventId));
    }

    @GetMapping(value = "/device/displays/{deviceId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter tv(@PathVariable String deviceId, Actor device, @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        return hub.forStations(stationsOf(deviceId, device), SseHub.Audience.TV, parse(lastEventId));
    }

    @GetMapping("/device/displays/{deviceId}/snapshot")
    public DisplayQueries.DisplaySnapshot tvSnapshot(@PathVariable String deviceId, Actor device) {
        return displays.tv(stationsOf(deviceId, device));
    }

    @GetMapping(value = "/device/doors/{servicePointId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter door(@PathVariable String servicePointId, Actor device, @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        return hub.forServicePoint(servicePointId, parse(lastEventId));
    }

    @GetMapping("/device/doors/{servicePointId}/snapshot")
    public DisplayQueries.DoorSnapshot doorSnapshot(@PathVariable String servicePointId, Actor device) {
        return displays.door(servicePointId);
    }

    private List<String> stationsOf(String deviceId, Actor device) {
        Device d = devices.findById(deviceId).orElseThrow(() -> ApiException.notFound("device " + deviceId));
        if (!d.getId().equals(device.id()) && !device.hasRole("ADMIN")) {
            throw ApiException.forbidden("Device key does not belong to " + deviceId);
        }
        List<String> ids = d.stationIdList();
        if (ids.isEmpty()) {
            throw ApiException.validation("Device has no stations configured");
        }
        return ids;
    }

    private static Long parse(String lastEventId) {
        if (lastEventId == null || lastEventId.isBlank()) {
            return null;
        }
        try {
            return Long.parseLong(lastEventId.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
