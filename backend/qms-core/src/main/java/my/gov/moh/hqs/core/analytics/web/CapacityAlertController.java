package my.gov.moh.hqs.core.analytics.web;

import my.gov.moh.hqs.core.analytics.CapacityAlertService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Clinic capacity alerts. API-A22 (ADMIN or MANAGEMENT reads, ADMIN changes): active alerts with history, and the
 * per-station thresholds. API-S26 (staff of the station): the station's active alerts for the call panel banner.
 */
@RestController
@RequestMapping("/api/v1")
public class CapacityAlertController {

    private final CapacityAlertService alerts;
    private final Clock clock;

    public CapacityAlertController(CapacityAlertService alerts, Clock clock) {
        this.alerts = alerts;
        this.clock = clock;
    }

    public record AlertsResponse(List<CapacityAlertService.AlertView> active, List<CapacityAlertService.AlertView> history, Instant from, Instant to) {
    }

    public record ThresholdRequest(Integer waitAlertMinutes, Integer queueLengthAlert) {
    }

    /** API-A22: active alerts and the history (raised in [from, to), default the last 7 days, newest first, max 500). */
    @GetMapping("/admin/capacity-alerts")
    public AlertsResponse list(@RequestParam(required = false) Instant from, @RequestParam(required = false) Instant to, Actor actor) {
        Instant now = Instant.now(clock);
        Instant end = to != null ? to : now.plus(1, ChronoUnit.MINUTES);
        Instant start = from != null ? from : end.minus(7, ChronoUnit.DAYS);
        if (!start.isBefore(end)) {
            throw ApiException.validation("'from' must be before 'to'");
        }
        return new AlertsResponse(alerts.active(), alerts.history(start, end), start, end);
    }

    /** API-A22: thresholds per station with the current load. */
    @GetMapping("/admin/capacity-alerts/thresholds")
    public List<CapacityAlertService.ThresholdView> thresholds(Actor actor) {
        return alerts.thresholds();
    }

    /** API-A22: set a station's thresholds; null or 0 switches one off (ADMIN, audited). */
    @PutMapping("/admin/capacity-alerts/thresholds/{stationId}")
    public CapacityAlertService.ThresholdView putThresholds(@PathVariable String stationId, @RequestBody ThresholdRequest req, Actor actor) {
        return alerts.setThresholds(stationId, req.waitAlertMinutes(), req.queueLengthAlert(), actor);
    }

    /** API-S26: the station's active capacity alerts (call panel banner; live updates come as EV-17 / EV-18). */
    @GetMapping("/staff/stations/{stationId}/capacity-alerts")
    public List<CapacityAlertService.AlertView> stationAlerts(@PathVariable String stationId, Actor actor) {
        if (!actor.mayOperate(stationId)) {
            throw ApiException.forbidden("Not allowed to view station " + stationId);
        }
        return alerts.activeAt(stationId);
    }
}
