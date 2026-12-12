package my.gov.moh.hqs.core.shared.outbox;

/** Event names of docs/spec/04 §6 (SSE) and 05 §5 (messages), plus internal ones. */
public final class EventTypes {

    private EventTypes() {
    }

    // SSE (EV-nn)
    public static final String QUEUE_SNAPSHOT = "queue.snapshot";
    public static final String QUEUE_UPDATED = "queue.updated";
    public static final String ENTRY_CALLED = "entry.called";
    public static final String ENTRY_RECALLED = "entry.recalled";
    public static final String ENTRY_SERVING = "entry.serving";
    public static final String ENTRY_DONE = "entry.done";
    public static final String ENTRY_NO_SHOW = "entry.no_show";
    public static final String ENTRY_SKIPPED = "entry.skipped";
    public static final String ENTRY_ARRIVED = "entry.arrived";
    public static final String DISPLAY_ANNOUNCE = "display.announce";
    public static final String TRACKER_POSITION = "tracker.position";
    public static final String TRACKER_CALLED = "tracker.called";
    public static final String TRACKER_DONE = "tracker.done";
    public static final String STATION_STATUS = "station.status";
    /** EV-15, EV-16: a room or counter goes on break ("Rehat") and comes back (API-S23, API-S24). */
    public static final String SERVICE_POINT_PAUSED = "service_point.paused";
    public static final String SERVICE_POINT_RESUMED = "service_point.resumed";
    /** EV-17, EV-18: a station's capacity alert (longest wait or queue length over its threshold) is raised or cleared (API-A22). Staff only. */
    public static final String STATION_ALERT_RAISED = "station.alert_raised";
    public static final String STATION_ALERT_CLEARED = "station.alert_cleared";
    /** EV-19: a lab patient's sample was taken (COLLECTED) or the result is ready (RESULT_READY), V16. Lab staff stream only. */
    public static final String LAB_STAGE = "lab.stage_changed";
    public static final String HEARTBEAT = "heartbeat";

    // outbound messages (MSG-10..13) and notification triggers
    public static final String VISIT_CHECKED_IN = "qms.visit.checked_in";
    public static final String VISIT_STEP_COMPLETED = "qms.visit.step_completed";
    public static final String VISIT_COMPLETED = "qms.visit.completed";
    public static final String FIVE_LEFT = "qms.notify.five_left";
    /** Day-before appointment reminder (docs/spec/07 §3, V12): clinic, time and check-in link; no name or MRN. Not on any SSE stream. */
    public static final String APPOINTMENT_REMINDER = "qms.notify.appointment_reminder";
    public static final String PHARMACY_STAGE = "pharmacy.stage_changed";
}
