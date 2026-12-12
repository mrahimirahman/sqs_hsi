package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.journey.JourneyEngine;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueRepositories;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.PatientRef;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Staff visit operations: counter check-in and walk-in (API-S11), the patients-in-hospital grid (API-S12), add a station (API-S13), early entry (API-S14). */
@RestController
@RequestMapping("/api/v1/staff")
public class StaffVisitController {

    private final VisitService visits;
    private final VisitRepositories.Visits visitRepo;
    private final QueueRepositories.Entries entries;
    private final QueueQueries queueQueries;
    private final JourneyEngine journey;
    private final NumberingService numbering;
    private final HqsProperties props;
    private final Clock clock;

    public StaffVisitController(VisitService visits, VisitRepositories.Visits visitRepo, QueueRepositories.Entries entries, QueueQueries queueQueries,
                                JourneyEngine journey, NumberingService numbering, HqsProperties props, Clock clock) {
        this.visits = visits;
        this.visitRepo = visitRepo;
        this.entries = entries;
        this.queueQueries = queueQueries;
        this.journey = journey;
        this.numbering = numbering;
        this.props = props;
        this.clock = clock;
    }

    public record StaffCheckInRequest(String mrn, String ic, String priorityCategory, String firstStationId, Boolean walkIn, Boolean allowEarly,
                                      String language, String presence, String seriesOverride) {
    }

    /**
     * API-S11 (REQ-04, REQ-22): the counter checks a patient in, early when needed, or creates a walk-in visit at a
     * chosen station. The counter's own location decides the series; a category override is audited.
     */
    @PostMapping("/visits")
    public ResponseEntity<VisitDtos.CheckInResponse> checkIn(@RequestBody StaffCheckInRequest req, Actor actor) {
        requireCounter(actor);
        String mrn = blankToNull(req.mrn());
        String ic = blankToNull(req.ic());
        if (mrn == null && ic == null) {
            throw ApiException.validation("mrn or ic is required");
        }
        VisitService.Identified id = visits.identify(mrn == null ? null : mrn.toUpperCase(Locale.ROOT), ic == null ? null : ic.replaceAll("[^0-9A-Za-z]", ""));
        boolean walkIn = Boolean.TRUE.equals(req.walkIn());
        if (walkIn && blankToNull(req.firstStationId()) == null) {
            throw ApiException.validation("first_station_id is required for a walk-in");
        }
        Visit.Presence presence = "VIRTUAL".equalsIgnoreCase(req.presence()) ? Visit.Presence.VIRTUAL : Visit.Presence.PHYSICAL;
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(id.patientId(), Visit.Channel.COUNTER, presence,
                req.language() == null ? "ms" : req.language(), Boolean.TRUE.equals(req.allowEarly()), walkIn ? req.firstStationId().trim() : null,
                blankToNull(req.priorityCategory()), actor, null, blankToNull(req.seriesOverride()), Set.of()));
        return ResponseEntity.status(HttpStatus.CREATED).body(response(r));
    }

    public record VisitRow(UUID visitId, String ticket, String series, String status, String priorityCategory, boolean urgent, PatientRef patient,
                           QueueViewsRef currentStation, String entryStatus, Integer waitingMin, String presence, Instant openedAt,
                           List<my.gov.moh.hqs.core.queue.QueueViews.StepView> journey) {
    }

    public record QueueViewsRef(String id, String name) {
    }

    /** API-S12: today's patients in the hospital, filtered by free text (ticket, MRN, name), current station, visit status and category. */
    @GetMapping("/visits")
    public List<VisitRow> search(@RequestParam(required = false) String q, @RequestParam(required = false) String station,
                                 @RequestParam(required = false) String status, @RequestParam(required = false) String category,
                                 @RequestParam(required = false, defaultValue = "ms") String language, Actor actor) {
        LocalDate today = LocalDate.now(clock);
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<Visit> todays = status == null || status.isBlank()
                ? visitRepo.findActiveOn(props.getFacility(), today)
                : visitRepo.findByFacilityCodeAndServiceDateAndStatus(props.getFacility(), today, Visit.Status.valueOf(status.toUpperCase(Locale.ROOT)));
        return todays.stream()
                .filter(v -> category == null || category.isBlank() || category.equalsIgnoreCase(v.getPriorityCategory()))
                .map(v -> row(v, language))
                .filter(row -> station == null || station.isBlank() || (row.currentStation() != null && station.equalsIgnoreCase(row.currentStation().id())))
                .filter(row -> needle.isEmpty() || matches(row, needle))
                .sorted((a, b) -> b.openedAt().compareTo(a.openedAt()))
                .limit(200)
                .toList();
    }

    public record AddStepRequest(String stationId, String position) {
    }

    /** API-S13 (EC-03, EC-08): a station added by staff, right after the current one or at the end of the journey. */
    @PostMapping("/visits/{visitId}/steps")
    public Map<String, Object> addStep(@PathVariable UUID visitId, @RequestBody AddStepRequest req, Actor actor) {
        requireCounter(actor);
        if (blankToNull(req.stationId()) == null) {
            throw ApiException.validation("station_id is required");
        }
        JourneyEngine.Position position = "LAST".equalsIgnoreCase(req.position()) ? JourneyEngine.Position.LAST : JourneyEngine.Position.NEXT;
        journey.addStep(visitId, req.stationId().trim(), position, actor);
        Visit v = visits.get(visitId);
        return Map.of("visit_id", visitId, "journey", queueQueries.journeyView(visitId, v.getLanguage()));
    }

    /** API-S14 (REQ-05, EC-14): a planned visit is checked in before its window; a checked-in one has its next step released early. */
    @PostMapping("/visits/{visitId}/allow-early")
    public Map<String, Object> allowEarly(@PathVariable UUID visitId, Actor actor) {
        requireCounter(actor);
        Visit v = visits.get(visitId);
        if (v.getStatus() == Visit.Status.PLANNED) {
            visits.checkIn(new VisitService.CheckInCommand(v.getPatientId(), Visit.Channel.COUNTER, Visit.Presence.PHYSICAL, v.getLanguage(), true, null, null, actor));
        } else {
            journey.allowEarly(visitId, actor);
        }
        return Map.of("visit_id", visitId, "journey", queueQueries.journeyView(visitId, v.getLanguage()));
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------

    private VisitDtos.CheckInResponse response(VisitService.CheckInResult r) {
        Visit v = r.visit();
        var journeyView = queueQueries.journeyView(v.getId(), v.getLanguage());
        VisitDtos.PrintPayload print = new VisitDtos.PrintPayload(v.getTicketNo(), r.trackerUrl(), Instant.now(clock), journeyView);
        VisitDtos.SeriesRef series = numbering.series(v.getSeriesCode()).map(KioskController::seriesRef).orElse(null);
        return new VisitDtos.CheckInResponse(v.getId(), v.getTicketNo(), journeyView, r.trackerToken(), r.trackerUrl(), print, series, v.getPriorityCategory(), null);
    }

    private VisitRow row(Visit v, String language) {
        PatientRef patient = visits.patientOf(v);
        List<QueueEntry> live = entries.liveForVisit(v.getId());
        QueueEntry current = live.isEmpty() ? null : live.get(live.size() - 1);
        QueueViewsRef station = current == null ? null : refOf(current.getStationId(), language);
        Integer waiting = current == null || current.getStatus() != QueueEntry.Status.WAITING ? null
                : (int) java.time.Duration.between(current.getJoinedAt(), Instant.now(clock)).toMinutes();
        return new VisitRow(v.getId(), v.getTicketNo(), v.getSeriesCode(), v.getStatus().name(), v.getPriorityCategory(), v.isUrgent(), patient, station,
                current == null ? null : current.getStatus().name(), waiting, v.getPresence().name(), v.getOpenedAt(),
                queueQueries.journeyView(v.getId(), language));
    }

    private QueueViewsRef refOf(String stationId, String language) {
        var ref = queueQueries.stationRef(stationId, language);
        return new QueueViewsRef(ref.id(), ref.name());
    }

    private static boolean matches(VisitRow row, String needle) {
        return (row.ticket() != null && row.ticket().toLowerCase(Locale.ROOT).contains(needle))
                || (row.patient() != null && row.patient().mrn() != null && row.patient().mrn().toLowerCase(Locale.ROOT).contains(needle))
                || (row.patient() != null && row.patient().name() != null && row.patient().name().toLowerCase(Locale.ROOT).contains(needle));
    }

    private static void requireCounter(Actor actor) {
        if (!(actor.hasRole("COUNTER") || actor.hasRole("CLINIC"))) {
            throw ApiException.forbidden("Counter or clinic role required");
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
