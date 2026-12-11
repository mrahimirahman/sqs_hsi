package my.gov.moh.hqs.notify;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.Map;

/** Skeleton provider: one log line per notification, carrying only the visit id and ticket (docs/spec/08 §6). */
@Component
@Profile({"log", "default"})
public class LogProvider implements NotificationConsumer.Provider {

    private static final Logger log = LoggerFactory.getLogger("notifications");

    @Override
    public void send(String kind, String visitId, String ticket, Map<String, Object> payload) {
        Object extra = switch (kind) {
            case "FIVE_LEFT" -> "ahead=" + payload.get("ahead") + " estimate_min=" + payload.get("estimate_min");
            case "CALLED", "RECALLED" -> "service_point=" + (payload.get("service_point_label") != null ? payload.get("service_point_label")
                    : payload.get("service_point") instanceof Map<?, ?> sp ? sp.get("label") : "");
            default -> "";
        };
        log.info("notify kind={} visit={} ticket={} channel=LOG {}", kind, visitId, ticket, extra);
    }
}
