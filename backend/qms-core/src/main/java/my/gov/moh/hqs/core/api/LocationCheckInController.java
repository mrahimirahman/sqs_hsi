package my.gov.moh.hqs.core.api;

import jakarta.servlet.http.HttpServletRequest;
import my.gov.moh.hqs.core.admin.Facility;
import my.gov.moh.hqs.core.admin.Geofence;
import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.payment.PaymentIntent;
import my.gov.moh.hqs.core.payment.PaymentService;
import my.gov.moh.hqs.core.payment.PaymentViews;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.shared.web.LookupThrottle;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.LocationCheck;
import my.gov.moh.hqs.core.visit.Patient;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * API-P18: phone check-in by location, "Daftar masuk sekarang — anda di hospital" (docs/spec/08 §4 "Location").
 *
 * <p>The patient holds either the same-day lookup token of the poster flow (API-P01, scope APPOINTMENT) or the tracker
 * token of a PLANNED visit (scope VISIT). The browser takes one high-accuracy fix when the patient presses the button
 * and sends latitude, longitude and the reported accuracy once; the server computes the haversine distance to the
 * facility's geofence (API-A24) and checks in only when the fix is inside {@code radius + accuracy} and the accuracy is
 * no worse than {@link Geofence#MAX_ACCURACY_M}. The coordinates are never stored or logged: the attempt is kept as a
 * {@link LocationCheck} with the outcome, a distance band and the accuracy only (docs/spec/08 §5).
 *
 * <p>A verified fix performs exactly the API-P15 check-in: where the location collects the fee the answer is 202 with
 * the iPayment page, otherwise 201 with the number. Rejected fixes (OUTSIDE_GEOFENCE) and bad tokens or posters count
 * against the same per-address limit as API-P01 ({@code LOOKUP_ATTEMPTS}); a low-accuracy fix does not.
 */
@RestController
@RequestMapping("/api/v1/public/location-check-in")
public class LocationCheckInController {

    private static final String THROTTLE_PREFIX = "geo:";

    private final TokenService tokens;
    private final VisitService visits;
    private final VisitRepositories.Visits visitRepo;
    private final VisitRepositories.Appointments appointments;
    private final VisitRepositories.Patients patients;
    private final LocationCheck.Repository checks;
    private final StationService stations;
    private final NumberingService numbering;
    private final PaymentService payments;
    private final QueueQueries queueQueries;
    private final LookupThrottle throttle;
    private final AuditService audit;
    private final HqsProperties props;
    private final Clock clock;
    private final TransactionTemplate tx;

    public LocationCheckInController(TokenService tokens, VisitService visits, VisitRepositories.Visits visitRepo,
                                     VisitRepositories.Appointments appointments, VisitRepositories.Patients patients,
                                     LocationCheck.Repository checks, StationService stations, NumberingService numbering,
                                     PaymentService payments, QueueQueries queueQueries, LookupThrottle throttle, AuditService audit,
                                     HqsProperties props, Clock clock, TransactionTemplate tx) {
        this.tokens = tokens;
        this.visits = visits;
        this.visitRepo = visitRepo;
        this.appointments = appointments;
        this.patients = patients;
        this.checks = checks;
        this.stations = stations;
        this.numbering = numbering;
        this.payments = payments;
        this.queueQueries = queueQueries;
        this.throttle = throttle;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
        this.tx = tx;
    }

    /** What the phone needs to decide whether to offer the button; never the facility centre or anything about the patient. */
    public record StatusView(boolean enabled, boolean eligible, Instant opensAt, boolean alreadyCheckedIn, int radiusM, int maxAccuracyM,
                             boolean selfPayment) {
    }

    public record LocationCheckInRequest(Double latitude, Double longitude, Double accuracyM, String language, List<String> declaredCategories,
                                         String locationCode, String posterCode) {
    }

    /** API-P18 (read): is phone check-in by location offered for this token now? */
    @GetMapping("/{token}")
    public StatusView status(@PathVariable String token) {
        Target target = target(tokens.resolve(token));
        IssuingLocation loc = defaultLocation();
        Facility f = stations.facility();
        VisitService.Identified id = visits.identify(target.patient().getMrn(), null, loc == null ? null : loc.code(), Set.of());
        return new StatusView(enabled(f), id.eligible() && !id.alreadyCheckedIn(), id.opensAt(), id.alreadyCheckedIn(), f.getGeofenceRadiusM(),
                Geofence.MAX_ACCURACY_M, loc != null && loc.isSelfPaymentEnabled());
    }

    /** API-P18: one fix in, a check-in (201 / 202) or OUTSIDE_GEOFENCE (403) / LOW_ACCURACY (422) / GEOFENCE_DISABLED (409) out. */
    @PostMapping("/{token}")
    public ResponseEntity<PaymentViews.SelfCheckInResponse> checkIn(@PathVariable String token, @RequestBody LocationCheckInRequest req,
                                                                    HttpServletRequest http) {
        String key = THROTTLE_PREFIX + clientIp(http);
        throttle.check(key);
        Target target;
        IssuingLocation loc;
        try {
            target = target(tokens.resolve(token));
            loc = req.locationCode() != null && !req.locationCode().isBlank() ? requirePoster(req.locationCode(), req.posterCode()) : defaultLocation();
        } catch (ApiException e) {
            if (e.getStatus() == HttpStatus.UNAUTHORIZED || e.getStatus() == HttpStatus.FORBIDDEN) {
                throttle.failed(key);
            }
            throw e;
        }
        if (loc == null) {
            throw ApiException.conflict("COUNTER_REQUIRED", "No issuing location is configured for phone check-in");
        }
        Facility f = stations.facility();
        if (!enabled(f)) {
            throw ApiException.conflict("GEOFENCE_DISABLED", "Check-in by location is not switched on; please use the kiosk or the counter");
        }
        if (req.latitude() == null || req.longitude() == null || !Geofence.validLatLng(req.latitude(), req.longitude())) {
            throw ApiException.validation("latitude and longitude are required");
        }

        // the same gates as API-P15, before the fix is judged: no visit already, an appointment today, window open (EC-14)
        VisitService.Identified id = visits.identify(target.patient().getMrn(), null, loc.code(), Set.of());
        if (id.alreadyCheckedIn()) {
            Visit open = visitRepo.findOpen(target.patient().getId(), props.getFacility(), LocalDate.now(clock)).orElseThrow();
            throw ApiException.conflict("ALREADY_CHECKED_IN", "A visit already exists today; ticket " + open.getTicketNo())
                    .with("tracker_token", tokens.issueForVisit(open.getId(), open.getServiceDate(), Visit.Channel.SELF_QR.name()))
                    .with("ticket", open.getTicketNo());
        }
        if (id.appointmentsToday().isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
        }
        if (!id.eligible()) {
            throw new ApiException(HttpStatus.TOO_EARLY, "BEFORE_WINDOW", "Check-in opens later").with("opens_at", String.valueOf(id.opensAt()));
        }

        Geofence.Result result = Geofence.evaluate(f.getGeofenceLat(), f.getGeofenceLng(), f.getGeofenceRadiusM(),
                req.latitude(), req.longitude(), req.accuracyM() == null ? Double.NaN : req.accuracyM());
        Instant now = Instant.now(clock);
        UUID plannedVisit = visitRepo.findOpen(target.patient().getId(), props.getFacility(), LocalDate.now(clock)).map(Visit::getId).orElse(null);
        LocationCheck check = checks.save(new LocationCheck(props.getFacility(), plannedVisit, target.appointmentId(), result.outcome().name(),
                result.distanceBucket(), result.accuracyM(), now));
        Actor actor = Actor.patient(target.token().getTokenHash().substring(0, 12));
        switch (result.outcome()) {
            case LOW_ACCURACY -> throw new ApiException(HttpStatus.valueOf(422), "LOW_ACCURACY",
                    "The location fix is not precise enough; try again outdoors or use the kiosk")
                    .with("accuracy_m", result.accuracyM()).with("max_accuracy_m", Geofence.MAX_ACCURACY_M);
            case OUTSIDE_GEOFENCE -> {
                throttle.failed(key);
                throw new ApiException(HttpStatus.FORBIDDEN, "OUTSIDE_GEOFENCE", "You do not appear to be at the hospital yet")
                        .with("distance_m", result.distanceM()).with("radius_m", f.getGeofenceRadiusM());
            }
            case VERIFIED -> {
                throttle.succeeded(key);
                Map<String, Object> after = new LinkedHashMap<>();
                after.put("outcome", result.outcome().name());
                after.put("distance_bucket", result.distanceBucket());
                after.put("accuracy_m", String.valueOf(result.accuracyM()));
                after.put("location", loc.code());
                tx.executeWithoutResult(s -> audit.record(actor, "visit.location_check", "location_check", check.getId().toString(), null, after));
            }
        }

        Set<String> declared = req.declaredCategories() == null ? Set.of() : new HashSet<>(req.declaredCategories());
        String language = req.language() == null ? "ms" : req.language();
        if (loc.isSelfPaymentEnabled()) {
            PaymentIntent intent = payments.start(target.patient().getId(), loc.code(), language, declared, Visit.Channel.SELF_QR, actor);
            PaymentViews.SelfCheckInResponse body = payments.view(intent);
            return ResponseEntity.status(body.ticket() != null ? HttpStatus.CREATED : HttpStatus.ACCEPTED).body(body);
        }
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(target.patient().getId(), Visit.Channel.SELF_QR,
                Visit.Presence.PHYSICAL, language, false, null, null, actor, loc.code(), null, declared));
        if (plannedVisit == null) {
            checks.save(check.attach(r.visit().getId()));
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(plainView(r));
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------

    private record Target(PatientToken token, Patient patient, UUID appointmentId) {
    }

    /** APPOINTMENT token (poster lookup or appointment link) or VISIT token of today's PLANNED visit. */
    private Target target(PatientToken t) {
        LocalDate today = LocalDate.now(clock);
        if (t.getScope() == PatientToken.Scope.APPOINTMENT && t.getAppointmentId() != null) {
            Appointment a = appointments.findById(t.getAppointmentId()).orElseThrow(() -> ApiException.notFound("appointment"));
            if (!today.equals(a.getServiceDate())) {
                throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
            }
            return new Target(t, patient(a.getPatientId()), a.getId());
        }
        if (t.getScope() == PatientToken.Scope.VISIT && t.getVisitId() != null) {
            Visit v = visits.get(t.getVisitId());
            if (!today.equals(v.getServiceDate())) {
                throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
            }
            return new Target(t, patient(v.getPatientId()), null);
        }
        throw ApiException.validation("A lookup or tracker token is required");
    }

    private Patient patient(UUID id) {
        return patients.findById(id).orElseThrow(() -> ApiException.notFound("patient"));
    }

    private static boolean enabled(Facility f) {
        return f.isGeofenceEnabled() && f.getGeofenceLat() != null && f.getGeofenceLng() != null;
    }

    private IssuingLocation defaultLocation() {
        String code = numbering.resolveLocation(null);
        return code == null ? null : numbering.location(code).orElse(null);
    }

    private IssuingLocation requirePoster(String locationCode, String posterCode) {
        String code = locationCode.trim().toUpperCase();
        IssuingLocation loc = numbering.location(code).orElseThrow(() -> ApiException.notFound("issuing location " + code));
        if (!PosterCodes.matches(props.getSecurity().getJwtSecret(), props.getFacility(), loc.code(), posterCode)) {
            throw ApiException.forbidden("This poster code is not valid; scan the poster again");
        }
        return loc;
    }

    private PaymentViews.SelfCheckInResponse plainView(VisitService.CheckInResult r) {
        Visit v = r.visit();
        PaymentViews.SeriesRef series = numbering.series(v.getSeriesCode())
                .map(s -> new PaymentViews.SeriesRef(s.code(), s.getNameBm(), s.getNameEn(), s.getCountersBm(), s.getCountersEn())).orElse(null);
        return new PaymentViews.SelfCheckInResponse(null, v.getId(), v.getTicketNo(), queueQueries.journeyView(v.getId(), v.getLanguage()), r.trackerToken(),
                r.trackerUrl(), v.getOpenedAt(), series, v.getPriorityCategory(), null);
    }

    private static String clientIp(HttpServletRequest http) {
        String fwd = http.getHeader("X-Forwarded-For");
        return fwd != null && !fwd.isBlank() ? fwd.split(",")[0].trim() : http.getRemoteAddr();
    }
}
