package my.gov.moh.hqs.notify;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Map;

/** Skeleton provider: one log line per notification, carrying only the visit id and ticket, or a reminder's clinic, time and link (docs/spec/08 §6). */
@Component
@Profile({"log", "default"})
public class LogProvider implements NotificationConsumer.Provider {

    private static final Logger log = LoggerFactory.getLogger("notifications");

    @Override
    public void send(String kind, String visitId, String ticket, Map<String, Object> payload) {
        if ("APPOINTMENT_REMINDER".equals(kind)) {
            // no SMS gateway yet (docs/spec/07 §2): the reminder is a log line; clinic, time and link only
            log.info("notify kind={} reminder={} date={} time={} station={} count={} link_kind={} subscriptions={} channel=LOG text=\"{}\"", kind,
                    payload.get("reminder_id"), payload.get("service_date"), payload.get("appointment_time"), payload.get("station_id"),
                    payload.get("appointment_count"), payload.get("link_kind"), payload.get("subscriptions"), PushMessages.build(kind, "ms", payload).body());
            return;
        }
        Object extra = switch (kind) {
            case "FIVE_LEFT" -> "ahead=" + payload.get("ahead") + " estimate_min=" + payload.get("estimate_min");
            case "CALLED", "RECALLED" -> "service_point=" + (payload.get("service_point_label") != null ? payload.get("service_point_label")
                    : payload.get("service_point") instanceof Map<?, ?> sp ? sp.get("label") : "");
            default -> "";
        };
        log.info("notify kind={} visit={} ticket={} channel=LOG {}", kind, visitId, ticket, extra);
    }
}
