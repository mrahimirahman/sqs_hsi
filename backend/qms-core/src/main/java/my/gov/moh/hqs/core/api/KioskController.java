package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.PriorityCategory;
import my.gov.moh.hqs.core.admin.SeriesSelector;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.shared.web.IdempotencyGuard;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** API-D01 identify and API-D02 kiosk check-in. The kiosk is authenticated by its device key. */
@RestController
@RequestMapping("/api/v1/device/kiosk")
public class KioskController {

    private final VisitService visits;
    private final QueueQueries queueQueries;
    private final StationService stations;
    private final NumberingService numbering;
    private final TokenService tokens;
    private final IdempotencyGuard idempotency;
    private final Clock clock;

    public KioskController(VisitService visits, QueueQueries queueQueries, StationService stations, NumberingService numbering, TokenService tokens,
                           IdempotencyGuard idempotency, Clock clock) {
        this.visits = visits;
        this.queueQueries = queueQueries;
        this.stations = stations;
        this.numbering = numbering;
        this.tokens = tokens;
        this.idempotency = idempotency;
        this.clock = clock;
    }

    @PostMapping("/identify")
    public VisitDtos.IdentifyResponse identify(@RequestBody VisitDtos.IdentifyRequest req, Actor device) {
        String mrn = req.mrn();
        String ic = req.mykad() == null ? null : req.mykad().ic();
        if (mrn == null && req.qrPayload() != null) {
            // kiosk QR from the SMS or slip carries an appointment token; resolve it to the patient
            var t = tokens.resolve(req.qrPayload());
            if (t.getAppointmentId() == null) {
                throw ApiException.validation("QR code is not an appointment code");
            }
            throw ApiException.validation("Appointment QR check-in is not implemented in the skeleton; use MRN");
        }
        if (mrn == null && ic == null) {
            throw ApiException.validation("mrn, qr_payload or mykad is required");
        }
        String location = numbering.locationOfDevice(device.id());
        VisitService.Identified id = visits.identify(mrn, ic, location, Set.of());
        List<VisitDtos.AppointmentView> appts = id.appointmentsToday().stream().map(this::view).toList();
        boolean selfPayment = location != null && numbering.location(location).map(my.gov.moh.hqs.core.admin.IssuingLocation::isSelfPaymentEnabled).orElse(false);
        return new VisitDtos.IdentifyResponse(id.patientId().toString(), id.patient().masked(), appts, id.eligible(), id.opensAt(), id.alreadyCheckedIn(),
                id.priorityFlags(), id.category(), seriesRef(id.series()), redirectRef(id.series()),
                id.declarable().stream().map(KioskController::categoryRef).toList(), selfPayment);
    }

    @PostMapping("/check-in")
    public ResponseEntity<String> checkIn(@RequestBody VisitDtos.KioskCheckInRequest req, Actor device,
                                          @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        UUID patientId;
        try {
            patientId = UUID.fromString(req.identifyRef());
        } catch (IllegalArgumentException e) {
            throw ApiException.validation("identify_ref is invalid");
        }
        Set<String> declared = req.declaredCategories() == null ? Set.of() : new HashSet<>(req.declaredCategories());
        UUID groupOf = groupAnchor(tokens, req.groupToken()); // REQ-62: "Daftar ahli keluarga seterusnya" on the slip screen
        IdempotencyGuard.Stored stored = idempotency.run(idempotencyKey, "kiosk-check-in:" + patientId + ":" + req.language() + ":" + declared + ":" + groupOf,
                HttpStatus.CREATED.value(), () -> {
            VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(patientId, Visit.Channel.KIOSK, Visit.Presence.PHYSICAL,
                    req.language(), false, null, null, device, numbering.locationOfDevice(device.id()), null, declared, false, null, groupOf));
            var journey = queueQueries.journeyView(r.visit().getId(), r.visit().getLanguage());
            VisitDtos.PrintPayload print = req.print() ? new VisitDtos.PrintPayload(r.visit().getTicketNo(), r.trackerUrl(), Instant.now(clock), journey) : null;
            VisitDtos.SeriesRef series = numbering.series(r.visit().getSeriesCode()).map(KioskController::seriesRef).orElse(null);
            return new VisitDtos.CheckInResponse(r.visit().getId(), r.visit().getTicketNo(), journey, r.trackerToken(), r.trackerUrl(), print,
                    series, r.visit().getPriorityCategory(), visits.groupView(r.visit(), false, "KIOSK"));
        });
        return ResponseEntity.status(stored.status()).contentType(MediaType.APPLICATION_JSON).body(stored.body());
    }

    /**
     * REQ-62: the visit behind the first family member's tracker token. Only the patient's own token qualifies: a
     * companion link (read-only) cannot register anyone (EC-48).
     */
    static UUID groupAnchor(TokenService tokens, String groupToken) {
        if (groupToken == null || groupToken.isBlank()) {
            return null;
        }
        return tokens.groupAnchor(groupToken);
    }

    static VisitDtos.SeriesRef seriesRef(SeriesSelector.Choice c) {
        return c == null || c.isRedirect() || c.series() == null ? null : seriesRef(c.series());
    }

    static VisitDtos.SeriesRef seriesRef(TicketSeries s) {
        return new VisitDtos.SeriesRef(s.code(), s.getNameBm(), s.getNameEn(), s.getCountersBm(), s.getCountersEn());
    }

    static VisitDtos.RedirectRef redirectRef(SeriesSelector.Choice c) {
        return c != null && c.isRedirect() ? new VisitDtos.RedirectRef(c.rule().getMessageBm(), c.rule().getMessageEn()) : null;
    }

    static VisitDtos.CategoryRef categoryRef(PriorityCategory c) {
        return new VisitDtos.CategoryRef(c.code(), c.label("ms"), c.label("en"), c.isRequiresProof());
    }

    private VisitDtos.AppointmentView view(Appointment a) {
        return new VisitDtos.AppointmentView(a.getHisApptId(), QueueQueries.ref(stations.station(a.getStationId()), "ms"), a.getScheduledAt(), a.getStatus().name());
    }
}
