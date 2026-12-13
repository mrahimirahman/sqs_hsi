package my.gov.moh.hqs.core.queue.web;

import jakarta.validation.constraints.NotNull;
import my.gov.moh.hqs.core.admin.ServicePoint;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.queue.QueueViews;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.IdempotencyGuard;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/** API-S01, API-S03..S08, API-S17, API-S23..S25 (docs/spec/04 §5.2). */
@RestController
@RequestMapping("/api/v1/staff")
public class StaffQueueController {

    private final QueueService queue;
    private final QueueQueries queries;
    private final StationService stations;
    private final IdempotencyGuard idempotency;
    private final Clock clock;

    public StaffQueueController(QueueService queue, QueueQueries queries, StationService stations, IdempotencyGuard idempotency, Clock clock) {
        this.queue = queue;
        this.queries = queries;
        this.stations = stations;
        this.idempotency = idempotency;
        this.clock = clock;
    }

    @GetMapping("/stations/{stationId}/queue")
    public QueueViews.StationQueue stationQueue(@PathVariable String stationId, Actor actor,
                                                @RequestHeader(value = "Accept-Language", required = false) String language) {
        if (!actor.mayView(stationId)) {
            throw my.gov.moh.hqs.core.shared.web.ApiException.forbidden("Not assigned to station " + stationId);
        }
        return queries.stationQueue(stationId, lang(language));
    }

    @PostMapping("/service-points/{servicePointId}/call-next")
    public ResponseEntity<String> callNext(@PathVariable String servicePointId, Actor actor,
                                           @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "call-next:" + servicePointId + ":" + actor.effectiveUser(), () -> {
            Optional<QueueEntry> e = queue.callNext(servicePointId, actor);
            return e.map(entry -> Map.of("entry", view(entry))).orElse(null);
        });
    }

    public record PauseRequest(String reason) {
    }

    /** API-S23: the room goes on break ("Rehat"); call-next answers 409 SERVICE_POINT_PAUSED until API-S24. */
    @PostMapping("/service-points/{servicePointId}/pause")
    public ResponseEntity<String> pause(@PathVariable String servicePointId, @RequestBody(required = false) PauseRequest req, Actor actor,
                                        @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        String reason = req == null ? null : req.reason();
        return respond(key, "pause:" + servicePointId, () -> Map.of("service_point", state(queue.pause(servicePointId, reason, actor))));
    }

    /** API-S24: the break ends. */
    @PostMapping("/service-points/{servicePointId}/resume")
    public ResponseEntity<String> resume(@PathVariable String servicePointId, Actor actor,
                                         @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "resume:" + servicePointId, () -> Map.of("service_point", state(queue.resume(servicePointId, actor))));
    }

    /** API-S25: the entry call-next would pick now (same selector, no side effects), and whether the point is on break. */
    @GetMapping("/service-points/{servicePointId}/next-preview")
    public QueueViews.NextPreview nextPreview(@PathVariable String servicePointId, Actor actor,
                                              @RequestHeader(value = "Accept-Language", required = false) String language) {
        ServicePoint sp = stations.servicePoint(servicePointId);
        if (!actor.mayOperate(sp.getStationId())) {
            throw my.gov.moh.hqs.core.shared.web.ApiException.forbidden("Not allowed to operate station " + sp.getStationId());
        }
        QueueViews.EntryView next = queries.nextView(servicePointId, lang(language)).orElse(null);
        return new QueueViews.NextPreview(state(sp), next, Instant.now(clock));
    }

    private static QueueViews.ServicePointState state(ServicePoint sp) {
        return new QueueViews.ServicePointState(sp.getId(), sp.getLabel(), sp.getStationId(), sp.getStatus().name(), sp.isPaused(),
                sp.getPausedAt(), sp.getPausedBy(), sp.getPauseReason());
    }

    public record CategoryRequest(String category, String reason) {
    }

    public record ArrivalRequest(String qrPayload) {
    }

    /** API-S22 (REQ-43): the ticket QR scanned at this station's counter, or a typed ticket number. Idempotent. */
    @PostMapping("/stations/{stationId}/arrivals")
    public ResponseEntity<String> arrive(@PathVariable String stationId, @RequestBody ArrivalRequest req, Actor actor,
                                         @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                         @RequestHeader(value = "Accept-Language", required = false) String acceptLanguage) {
        return respond(key, "arrive:" + stationId + ":" + req.qrPayload(), () -> {
            QueueService.Arrival a = queue.arrive(stationId, req.qrPayload(), actor, lang(acceptLanguage));
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("entry", view(a.entry()));
            body.put("first_arrival", a.firstArrival());
            body.put("arrived_at", a.entry().getArrivedAt());
            queries.positionOf(a.entry().getVisitId()).ifPresent(p -> body.put("position", p));
            return body;
        });
    }

    /** API-S21 (EC-23): change the visit's priority category, e.g. to STANDARD when no card is shown. */
    @PostMapping("/visits/{visitId}/category")
    public ResponseEntity<String> category(@PathVariable UUID visitId, @RequestBody CategoryRequest req, Actor actor,
                                           @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "category:" + visitId + ":" + req.category(), () -> {
            var v = queue.changeCategory(visitId, req.category(), req.reason(), actor);
            return Map.of("visit_id", v.getId().toString(), "ticket", String.valueOf(v.getTicketNo()),
                    "series", String.valueOf(v.getSeriesCode()), "category", v.getPriorityCategory());
        });
    }

    public record TransferRequest(String targetStationId, Boolean keepPosition) {
    }

    /** API-S09 (EC-08): move the entry to another station; "keep position" carries the joining time. */
    @PostMapping("/entries/{entryId}/transfer")
    public Map<String, Object> transfer(@PathVariable UUID entryId, @RequestBody TransferRequest req, Actor actor) {
        if (req.targetStationId() == null || req.targetStationId().isBlank()) {
            throw my.gov.moh.hqs.core.shared.web.ApiException.validation("target_station_id is required");
        }
        QueueEntry created = queue.transfer(entryId, req.targetStationId().trim(), Boolean.TRUE.equals(req.keepPosition()), actor);
        return Map.of("new_entry", view(created));
    }

    public record UrgentRequest(String reason) {
    }

    /** API-S10 (REQ-18): the doctor marks the patient urgent; the visit's entries go to the front (U ordering). */
    @PostMapping("/visits/{visitId}/mark-urgent")
    public Map<String, Object> markUrgent(@PathVariable UUID visitId, @RequestBody(required = false) UrgentRequest req, Actor actor) {
        queue.markUrgent(visitId, req == null ? null : req.reason(), actor);
        return Map.of("visit_id", visitId, "urgent", true);
    }

    @PostMapping("/entries/{entryId}/recall")
    public ResponseEntity<String> recall(@PathVariable UUID entryId, Actor actor, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "recall:" + entryId, () -> Map.of("entry", view(queue.recall(entryId, actor))));
    }

    @PostMapping("/entries/{entryId}/skip")
    public ResponseEntity<String> skip(@PathVariable UUID entryId, Actor actor, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "skip:" + entryId, () -> Map.of("entry", view(queue.skip(entryId, actor))));
    }

    @PostMapping("/entries/{entryId}/no-show")
    public ResponseEntity<String> noShow(@PathVariable UUID entryId, Actor actor, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "no-show:" + entryId, () -> Map.of("entry", view(queue.noShow(entryId, actor))));
    }

    @PostMapping("/entries/{entryId}/serve-start")
    public ResponseEntity<String> serveStart(@PathVariable UUID entryId, Actor actor, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "serve-start:" + entryId, () -> Map.of("entry", view(queue.serveStart(entryId, actor))));
    }

    @PostMapping("/entries/{entryId}/serve-complete")
    public ResponseEntity<String> serveComplete(@PathVariable UUID entryId, Actor actor, @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "serve-complete:" + entryId, () -> {
            QueueEntry e = queue.serveComplete(entryId, actor);
            var next = queries.journeyView(e.getVisitId(), "ms").stream().filter(s -> "ACTIVE".equals(s.status())).findFirst().orElse(null);
            Map<String, Object> body = new java.util.HashMap<>();
            body.put("entry", view(e));
            body.put("next_step", next);
            return body;
        });
    }

    public record StageRequest(@NotNull QueueEntry.PharmacyStage stage) {
    }

    @PostMapping("/pharmacy/entries/{entryId}/stage")
    public ResponseEntity<String> stage(@PathVariable UUID entryId, @RequestBody StageRequest req, Actor actor,
                                        @RequestHeader(value = "Idempotency-Key", required = false) String key) {
        return respond(key, "stage:" + entryId + ":" + req.stage(), () -> Map.of("entry", view(queue.setPharmacyStage(entryId, req.stage(), actor))));
    }

    private QueueViews.EntryView view(QueueEntry e) {
        Station station = stations.station(e.getStationId());
        return queries.view(e, station, false, null, e.isUrgentCategory(), "ms", Instant.now(clock));
    }

    private ResponseEntity<String> respond(String key, String fingerprint, Supplier<Object> action) {
        IdempotencyGuard.Stored stored = idempotency.run(key, fingerprint, HttpStatus.OK.value(), action);
        if (stored.body() == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.status(stored.status()).contentType(MediaType.APPLICATION_JSON).body(stored.body());
    }

    private static String lang(String acceptLanguage) {
        return acceptLanguage != null && acceptLanguage.toLowerCase().startsWith("en") ? "en" : "ms";
    }
}
