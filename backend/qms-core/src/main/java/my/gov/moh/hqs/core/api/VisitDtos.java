package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.queue.QueueViews;
import my.gov.moh.hqs.core.visit.PatientRef;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Request and response shapes of the public and kiosk endpoints (docs/spec/04 §3–4). Serialised in snake_case. */
public final class VisitDtos {

    private VisitDtos() {
    }

    public record CheckInRequest(String token, String qrPayload, String presence, String language) {
    }

    public record IdentifyRequest(String mrn, String qrPayload, MyKad mykad) {
        public record MyKad(String ic, String name) {
        }
    }

    public record AppointmentView(String hisApptId, QueueViews.StationRef station, Instant scheduledAt, String status) {
    }

    /** The series a ticket is or would be issued from, as printed on the slip ("Pangkal 2 · Kaunter 5–7"). */
    public record SeriesRef(String code, String nameMs, String nameEn, String countersMs, String countersEn) {
    }

    /** A department that does not take a number at this location (REDIRECT rule, EC-24). */
    public record RedirectRef(String messageMs, String messageEn) {
    }

    public record CategoryRef(String code, String labelMs, String labelEn, boolean requiresProof) {
    }

    public record IdentifyResponse(String identifyRef, PatientRef patient, List<AppointmentView> appointmentsToday, boolean eligible,
                                   Instant opensAt, boolean alreadyCheckedIn, List<String> priorityFlags, String priorityCategory,
                                   SeriesRef series, RedirectRef redirect, List<CategoryRef> declarableCategories, boolean selfPayment) {
    }

    public record KioskCheckInRequest(String identifyRef, String language, boolean print, List<String> declaredCategories) {
    }

    /** API-P01: the poster QR's location and code plus the MRN or IC the patient typed (SCR-10). */
    public record LookupRequest(String locationCode, String posterCode, String mrn, String ic, String language) {
    }

    public record LocationRef(String code, String nameMs, String nameEn, boolean selfPayment) {
    }

    /** {@code lookupToken} (pa_, same day) starts the check-in; {@code trackerToken} is set instead when already checked in. */
    public record LookupResponse(String lookupToken, PatientRef patient, List<AppointmentView> appointmentsToday, boolean eligible, Instant opensAt,
                                 boolean alreadyCheckedIn, String trackerToken, String priorityCategory, SeriesRef series, RedirectRef redirect,
                                 List<CategoryRef> declarableCategories, LocationRef location) {
    }

    /** API-P15. */
    public record PhoneSelfCheckInRequest(String lookupToken, String locationCode, String posterCode, String language, List<String> declaredCategories) {
    }

    public record PrintPayload(String ticket, String qr, Instant issuedAt, List<QueueViews.StepView> journey) {
    }

    public record CheckInResponse(UUID visitId, String ticket, List<QueueViews.StepView> journey, String trackerToken, String trackerUrl, PrintPayload printPayload,
                                  SeriesRef series, String priorityCategory) {
    }

    public record VisitSummary(Long totalMin, Instant completedAt) {
    }

    public record VisitView(UUID visitId, String ticket, String status, QueueViews.Position current, List<QueueViews.StepView> journey,
                            String presence, VisitSummary summary, PatientRef patient) {
    }
}
