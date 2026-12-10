package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

/** API-P02 check-in and API-P03 tracker snapshot. Streams (API-P04) live in the display module. */
@RestController
@RequestMapping("/api/v1/public")
public class PublicVisitController {

    private final VisitService visits;
    private final TokenService tokens;
    private final QueueQueries queueQueries;

    public PublicVisitController(VisitService visits, TokenService tokens, QueueQueries queueQueries) {
        this.visits = visits;
        this.tokens = tokens;
        this.queueQueries = queueQueries;
    }

    @PostMapping("/check-in")
    public ResponseEntity<VisitDtos.CheckInResponse> checkIn(@RequestBody VisitDtos.CheckInRequest req) {
        String raw = req.token() != null ? req.token() : req.qrPayload();
        PatientToken t = tokens.resolve(raw);
        if (t.getScope() != PatientToken.Scope.APPOINTMENT || t.getAppointmentId() == null) {
            throw ApiException.validation("An appointment token is required to check in");
        }
        // Appointment-token check-in (self check-in, SMS QR) lands in the pilot (REQ-05); the skeleton uses the kiosk path.
        throw new ApiException(HttpStatus.NOT_IMPLEMENTED, "NOT_IMPLEMENTED", "Self check-in is a pilot feature; use the kiosk");
    }

    @GetMapping("/visits/{token}")
    public VisitDtos.VisitView visit(@PathVariable String token) {
        PatientToken t = tokens.resolve(token);
        if (t.getScope() != PatientToken.Scope.VISIT || t.getVisitId() == null) {
            throw ApiException.validation("Not a visit token");
        }
        return view(t.getVisitId());
    }

    VisitDtos.VisitView view(UUID visitId) {
        Visit v = visits.get(visitId);
        var journey = queueQueries.journeyView(v.getId(), v.getLanguage());
        var position = queueQueries.positionOf(v.getId()).orElse(null);
        VisitDtos.VisitSummary summary = v.getClosedAt() == null ? null
                : new VisitDtos.VisitSummary(v.getOpenedAt() == null ? null : Duration.between(v.getOpenedAt(), v.getClosedAt()).toMinutes(), v.getClosedAt());
        var patient = visits.patientOf(v);
        return new VisitDtos.VisitView(v.getId(), v.getTicketNo(), v.getStatus().name(), position, journey, v.getPresence().name(), summary,
                patient == null ? null : patient.masked());
    }
}
