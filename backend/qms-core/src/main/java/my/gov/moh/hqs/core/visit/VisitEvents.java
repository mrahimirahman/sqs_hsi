package my.gov.moh.hqs.core.visit;

import java.util.UUID;

/**
 * In-process Spring events published by the visit module and handled synchronously, in the same transaction,
 * by the journey and queue modules (docs/spec/03 §2, §4).
 */
public final class VisitEvents {

    private VisitEvents() {
    }

    /** A visit has just been checked in; the journey must be built and its first step activated. */
    public record VisitCheckedIn(UUID visitId, boolean allowEarly) {
    }

    /** A HIS order (lab, prescription, charge) arrived for a patient; open journeys may need a new step. */
    public record HisOrderReceived(UUID orderId, UUID patientId, HisOrder.Kind kind) {
    }

    /** A HIS order was cancelled. */
    public record HisOrderCancelled(UUID orderId, UUID patientId, HisOrder.Kind kind) {
    }

    /** MSG-09: the HIS reports a lab result ready; a clinic step waiting for it may now be released (V16). */
    public record LabResultReady(UUID orderId, UUID patientId) {
    }

    /** A new appointment for today arrived after check-in. */
    public record AppointmentAddedToday(UUID appointmentId, UUID patientId) {
    }

    /** A journey step is live at its station and needs a queue entry (or already has one). */
    public record StepActivated(UUID visitId, UUID stepId, String stationId, String initialPharmacyStage) {
    }

    /** Staff transfer (API-S09, EC-08): the journey ends the current step and activates a STAFF step at the target station. */
    public record TransferRequested(UUID visitId, UUID fromStepId, String toStationId) {
    }
}
