package my.gov.moh.hqs.core.api;

import jakarta.servlet.http.HttpServletRequest;
import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.payment.PaymentIntent;
import my.gov.moh.hqs.core.payment.PaymentService;
import my.gov.moh.hqs.core.payment.PaymentViews;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.visit.Feedback;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.shared.web.LookupThrottle;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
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
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Patient endpoints: same-day tokens in the path or body, no other credential (docs/spec/04 §3, spec/08 §3). */
@RestController
@RequestMapping("/api/v1/public")
public class PublicVisitController {

    private final VisitService visits;
    private final VisitRepositories.Visits visitRepo;
    private final VisitRepositories.Appointments appointments;
    private final TokenService tokens;
    private final QueueQueries queueQueries;
    private final NumberingService numbering;
    private final PaymentService payments;
    private final LookupThrottle throttle;
    private final HqsProperties props;
    private final Clock clock;
    private final QueueService queue;
    private final VisitRepositories.Feedbacks feedbacks;

    public PublicVisitController(VisitService visits, VisitRepositories.Visits visitRepo, VisitRepositories.Appointments appointments, TokenService tokens,
                                 QueueQueries queueQueries, NumberingService numbering, PaymentService payments, LookupThrottle throttle,
                                 HqsProperties props, Clock clock, QueueService queue, VisitRepositories.Feedbacks feedbacks) {
        this.visits = visits;
        this.visitRepo = visitRepo;
        this.appointments = appointments;
        this.tokens = tokens;
        this.queueQueries = queueQueries;
        this.numbering = numbering;
        this.payments = payments;
        this.throttle = throttle;
        this.props = props;
        this.clock = clock;
        this.queue = queue;
        this.feedbacks = feedbacks;
    }

    // ---- poster QR flow (SCR-10): lookup, then self-check-in with or without payment ----------------------------

    /**
     * API-P01: the poster QR carries the location and its poster code; the patient types the MRN or IC. Answers a
     * same-day lookup token for today's first appointment, or the tracker token when already checked in. Five failed
     * lookups from one address in an hour answer 429.
     */
    @PostMapping("/appointments/lookup")
    public VisitDtos.LookupResponse lookup(@RequestBody VisitDtos.LookupRequest req, HttpServletRequest http) {
        String ip = my.gov.moh.hqs.core.shared.web.ClientIp.of(http);
        throttle.check(ip);
        IssuingLocation loc;
        try {
            loc = requirePoster(req.locationCode(), req.posterCode());
        } catch (ApiException e) {
            throttle.failed(ip); // a wrong poster code counts as a failed attempt too
            throw e;
        }
        String mrn = blankToNull(req.mrn());
        String ic = blankToNull(req.ic());
        if (mrn == null && ic == null) {
            throw ApiException.validation("mrn or ic is required");
        }
        VisitService.Identified id;
        try {
            id = visits.identify(mrn == null ? null : mrn.toUpperCase(), ic == null ? null : ic.replaceAll("[^0-9A-Za-z]", ""), loc.code(), Set.of());
        } catch (ApiException e) {
            if ("NOT_FOUND".equals(e.getCode())) {
                throttle.failed(ip);
            }
            throw e;
        }
        if (id.appointmentsToday().isEmpty() && !id.alreadyCheckedIn()) {
            throttle.failed(ip);
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
        }
        throttle.succeeded(ip);
        LocalDate today = LocalDate.now(clock);
        // knowing a poster code and an IC must not open someone's tracker (docs/spec/08 §4): an existing visit is reported,
        // and the patient uses the link or slip they already have, or the counter
        String trackerToken = null;
        String lookupToken = id.appointmentsToday().isEmpty() ? null
                : tokens.issueForAppointment(id.appointmentsToday().get(0).getId(), today, "SELF_QR");
        List<VisitDtos.AppointmentView> appts = id.appointmentsToday().stream()
                .map(a -> new VisitDtos.AppointmentView(a.getHisApptId(), queueQueries.stationRef(a.getStationId(), "ms"), a.getScheduledAt(), a.getStatus().name()))
                .toList();
        return new VisitDtos.LookupResponse(lookupToken, id.patient().masked(), appts, id.eligible(), id.opensAt(), id.alreadyCheckedIn(), trackerToken,
                id.category(), KioskController.seriesRef(id.series()), KioskController.redirectRef(id.series()),
                id.declarable().stream().map(KioskController::categoryRef).toList(),
                new VisitDtos.LocationRef(loc.code(), loc.getNameBm(), loc.getNameEn(), loc.isSelfPaymentEnabled()));
    }

    /**
     * API-P15: "Daftar masuk & bayar" on the phone. At a location with self-payment on this is the kiosk flow of
     * docs/spec/13 without the QR: 202 sends the phone straight to the hosted page; 201 carries the number. At other
     * locations it is a plain self-check-in.
     */
    @PostMapping("/self-checkin")
    public ResponseEntity<PaymentViews.SelfCheckInResponse> selfCheckIn(@RequestBody VisitDtos.PhoneSelfCheckInRequest req) {
        PatientToken t = tokens.resolve(req.lookupToken());
        if (t.getScope() != PatientToken.Scope.APPOINTMENT || t.getAppointmentId() == null) {
            throw ApiException.validation("A lookup token is required");
        }
        Appointment a = appointments.findById(t.getAppointmentId()).orElseThrow(() -> ApiException.notFound("appointment"));
        IssuingLocation loc = requirePoster(req.locationCode(), req.posterCode());
        Set<String> declared = req.declaredCategories() == null ? Set.of() : new HashSet<>(req.declaredCategories());
        String language = req.language() == null ? "ms" : req.language();
        Actor actor = Actor.patient(t.getTokenHash().substring(0, 12));
        UUID groupOf = tokens.groupAnchor(req.groupToken()); // REQ-62: "Tambah ahli keluarga" from the tracker
        try {
            return selfCheckIn(a, loc, language, declared, actor, groupOf);
        } catch (ApiException e) {
            throw withoutTrackerToken(e);
        }
    }

    /** An ALREADY_CHECKED_IN answer to a phone carries the ticket only, never a tracker token (docs/spec/08 §4). */
    static ApiException withoutTrackerToken(ApiException e) {
        if (!"ALREADY_CHECKED_IN".equals(e.getCode()) || !e.getExtras().containsKey("tracker_token")) {
            return e;
        }
        ApiException copy = ApiException.conflict(e.getCode(), e.getMessage());
        e.getExtras().forEach((k, v) -> {
            if (!"tracker_token".equals(k)) {
                copy.with(k, v);
            }
        });
        return copy;
    }

    private ResponseEntity<PaymentViews.SelfCheckInResponse> selfCheckIn(Appointment a, IssuingLocation loc, String language, Set<String> declared, Actor actor,
                                                                         UUID groupOf) {
        if (loc.isSelfPaymentEnabled()) {
            PaymentIntent intent = payments.start(a.getPatientId(), loc.code(), language, declared, Visit.Channel.SELF_QR, actor, groupOf);
            PaymentViews.SelfCheckInResponse body = payments.view(intent);
            return ResponseEntity.status(body.ticket() != null ? HttpStatus.CREATED : HttpStatus.ACCEPTED).body(body);
        }
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(a.getPatientId(), Visit.Channel.SELF_QR, Visit.Presence.PHYSICAL,
                language, false, null, null, actor, loc.code(), null, declared, false, null, groupOf));
        return ResponseEntity.status(HttpStatus.CREATED).body(plainView(r));
    }

    /** API-P02: check in with an appointment token (SMS link) at the facility's default location, without payment. */
    @PostMapping("/check-in")
    public ResponseEntity<VisitDtos.CheckInResponse> checkIn(@RequestBody VisitDtos.CheckInRequest req) {
        String raw = req.token() != null ? req.token() : req.qrPayload();
        PatientToken t = tokens.resolve(raw);
        if (t.getScope() != PatientToken.Scope.APPOINTMENT || t.getAppointmentId() == null) {
            throw ApiException.validation("An appointment token is required to check in");
        }
        Appointment a = appointments.findById(t.getAppointmentId()).orElseThrow(() -> ApiException.notFound("appointment"));
        String location = numbering.resolveLocation(null);
        if (location != null && numbering.location(location).map(IssuingLocation::isSelfPaymentEnabled).orElse(false)) {
            throw ApiException.conflict("SELF_PAYMENT_REQUIRED", "This location collects the fee at check-in; use the poster QR flow");
        }
        Visit.Presence presence = "VIRTUAL".equalsIgnoreCase(req.presence()) ? Visit.Presence.VIRTUAL : Visit.Presence.PHYSICAL;
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(a.getPatientId(), Visit.Channel.SELF_QR, presence,
                req.language() == null ? "ms" : req.language(), false, null, null, Actor.patient(t.getTokenHash().substring(0, 12)), location, null, Set.of()));
        var journey = queueQueries.journeyView(r.visit().getId(), r.visit().getLanguage());
        VisitDtos.SeriesRef series = numbering.series(r.visit().getSeriesCode()).map(KioskController::seriesRef).orElse(null);
        return ResponseEntity.status(HttpStatus.CREATED).body(new VisitDtos.CheckInResponse(r.visit().getId(), r.visit().getTicketNo(), journey,
                r.trackerToken(), r.trackerUrl(), null, series, r.visit().getPriorityCategory(), null));
    }

    /**
     * API-P20 (REQ-62): the family group with a tracker token per member, so one phone can switch between the
     * children's tickets. The registering patient's own token only; a companion link gets 403 (EC-48).
     */
    @GetMapping("/visits/{token}/group")
    public my.gov.moh.hqs.core.visit.VisitViews.GroupView group(@PathVariable String token) {
        PatientToken t = tokens.resolveTracker(token);
        if (t.isCompanion()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "COMPANION_READ_ONLY", "A companion link cannot open the family's other tickets");
        }
        Visit v = visits.get(t.getVisitId());
        my.gov.moh.hqs.core.visit.VisitViews.GroupView g = visits.groupView(v, t.getTokenHash(), "GROUP");
        if (g == null) {
            throw ApiException.notFound("family group");
        }
        return g;
    }

    // ---- presence, acknowledgement, feedback (API-P05, API-P06, API-P11) -------------------------------------

    public record PresenceRequest(String presence) {
    }

    /** API-P05 (REQ-08): "Saya di sini" / "Tunggu di tempat lain". */
    @PostMapping("/visits/{token}/presence")
    public Map<String, Object> presence(@PathVariable String token, @RequestBody PresenceRequest req) {
        PatientToken t = visitToken(token);
        QueueEntry.Presence presence = "VIRTUAL".equalsIgnoreCase(req.presence()) ? QueueEntry.Presence.VIRTUAL : QueueEntry.Presence.PHYSICAL;
        queue.setPresence(t.getVisitId(), presence, Actor.patient(t.getTokenHash().substring(0, 12)));
        return Map.of("visit_id", t.getVisitId(), "presence", presence.name());
    }

    /** API-P06 (REQ-09): the patient is on the way; shown to the counter as a hint. */
    @PostMapping("/visits/{token}/on-my-way")
    public Map<String, Object> onMyWay(@PathVariable String token) {
        PatientToken t = visitToken(token);
        queue.onMyWay(t.getVisitId(), Actor.patient(t.getTokenHash().substring(0, 12)));
        return Map.of("visit_id", t.getVisitId(), "acknowledged", true);
    }

    public record FeedbackRequest(Integer score, String comment) {
    }

    /** API-P11 (REQ-10): one rating per visit, 1 to 5. */
    @PostMapping("/visits/{token}/feedback")
    public ResponseEntity<Map<String, Object>> feedback(@PathVariable String token, @RequestBody FeedbackRequest req) {
        PatientToken t = visitToken(token);
        if (req.score() == null || req.score() < 1 || req.score() > 5) {
            throw ApiException.validation("score must be between 1 and 5");
        }
        if (feedbacks.existsById(t.getVisitId())) {
            throw ApiException.conflict("FEEDBACK_EXISTS", "This visit was already rated");
        }
        Feedback f = feedbacks.save(new Feedback(t.getVisitId(), req.score(), req.comment(), java.time.Instant.now(clock)));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("visit_id", f.getVisitId(), "score", f.getScore()));
    }

    /** Acting for the patient: the visit token only; a companion link answers 403 COMPANION_READ_ONLY. */
    private PatientToken visitToken(String token) {
        return tokens.resolvePatient(token);
    }

    // ---- tracker (API-P03) ---------------------------------------------------------------------------------------

    /** API-P03: the visit token, or a companion link (read-only, {@code role: "companion"}). */
    @GetMapping("/visits/{token}")
    public VisitDtos.VisitView visit(@PathVariable String token) {
        PatientToken t = tokens.resolveTracker(token);
        return view(t.getVisitId(), t.isCompanion() ? VisitDtos.ROLE_COMPANION : VisitDtos.ROLE_PATIENT);
    }

    VisitDtos.VisitView view(UUID visitId) {
        return view(visitId, VisitDtos.ROLE_PATIENT);
    }

    VisitDtos.VisitView view(UUID visitId, String role) {
        Visit v = visits.get(visitId);
        var journey = queueQueries.journeyView(v.getId(), v.getLanguage());
        var position = queueQueries.positionOf(v.getId()).orElse(null);
        VisitDtos.VisitSummary summary = v.getClosedAt() == null ? null
                : new VisitDtos.VisitSummary(v.getOpenedAt() == null ? null : Duration.between(v.getOpenedAt(), v.getClosedAt()).toMinutes(), v.getClosedAt());
        var patient = visits.patientOf(v);
        return new VisitDtos.VisitView(v.getId(), v.getTicketNo(), v.getStatus().name(), position, journey, v.getPresence().name(), summary,
                patient == null ? null : companionSafe(patient.masked(), role), role,
                lab == null ? null : lab.trackerStatus(v.getId(), v.getLanguage()).orElse(null),
                VisitDtos.ROLE_COMPANION.equals(role) ? null : visits.groupView(v, null, "TRACKER")); // a companion sees one ticket only
    }

    private my.gov.moh.hqs.core.lab.LabService lab;

    /** The lab status on the tracker (V16): Sila ke Makmal darah / sampel diambil / tunggu keputusan. */
    @org.springframework.beans.factory.annotation.Autowired
    void setLab(my.gov.moh.hqs.core.lab.LabService lab) {
        this.lab = lab;
    }

    /** A companion sees the masked name only: no age or sex either (docs/spec/08 §5). */
    private static my.gov.moh.hqs.core.visit.PatientRef companionSafe(my.gov.moh.hqs.core.visit.PatientRef masked, String role) {
        return VisitDtos.ROLE_COMPANION.equals(role) ? new my.gov.moh.hqs.core.visit.PatientRef(null, masked.maskedName(), null, null, null) : masked;
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------

    private IssuingLocation requirePoster(String locationCode, String posterCode) {
        String code = locationCode == null ? "" : locationCode.trim().toUpperCase();
        IssuingLocation loc = numbering.location(code).orElseThrow(() -> ApiException.notFound("issuing location " + code));
        if (!PosterCodes.matches(props.getSecurity().derivationSecret(), props.getFacility(), loc.code(), posterCode)) {
            throw ApiException.forbidden("This poster code is not valid; scan the poster again");
        }
        return loc;
    }

    private PaymentViews.SelfCheckInResponse plainView(VisitService.CheckInResult r) {
        Visit v = r.visit();
        PaymentViews.SeriesRef series = numbering.series(v.getSeriesCode())
                .map(s -> new PaymentViews.SeriesRef(s.code(), s.getNameBm(), s.getNameEn(), s.getCountersBm(), s.getCountersEn())).orElse(null);
        return new PaymentViews.SelfCheckInResponse(null, v.getId(), v.getTicketNo(), queueQueries.journeyView(v.getId(), v.getLanguage()), r.trackerToken(),
                r.trackerUrl(), v.getOpenedAt(), series, v.getPriorityCategory(), visits.groupView(v, null, "SELF_QR"));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
