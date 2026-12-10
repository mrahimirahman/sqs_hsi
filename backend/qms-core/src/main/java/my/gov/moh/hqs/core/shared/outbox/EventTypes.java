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
    public static final String HEARTBEAT = "heartbeat";

    // outbound messages (MSG-10..13) and notification triggers
    public static final String VISIT_CHECKED_IN = "qms.visit.checked_in";
    public static final String VISIT_STEP_COMPLETED = "qms.visit.step_completed";
    public static final String VISIT_COMPLETED = "qms.visit.completed";
    public static final String FIVE_LEFT = "qms.notify.five_left";
    public static final String PHARMACY_STAGE = "pharmacy.stage_changed";
}
