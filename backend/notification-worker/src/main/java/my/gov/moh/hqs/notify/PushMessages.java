package my.gov.moh.hqs.notify;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Message texts per kind and language (docs/spec/07 §5): short, no name, no MRN. The payload follows the shape the
 * Angular service worker renders: {@code {"notification": {title, body, tag, lang, data.onActionClick}}}.
 */
public final class PushMessages {

    private PushMessages() {
    }

    public record Message(String title, String body) {
    }

    public static Message build(String kind, String language, Map<String, Object> payload) {
        boolean ms = !"en".equalsIgnoreCase(language);
        String ticket = str(payload.get("ticket"));
        String station = name(payload.get("station_name"), ms);
        String point = payload.get("service_point_label") != null ? str(payload.get("service_point_label"))
                : payload.get("service_point") instanceof Map<?, ?> sp ? str(sp.get("label")) : "";
        String where = String.join(" · ", java.util.stream.Stream.of(point, station).filter(s -> !s.isBlank()).toList());
        return switch (kind) {
            case "FIVE_LEFT" -> {
                String ahead = str(payload.get("ahead"));
                String est = str(payload.get("estimate_min"));
                yield ms
                        ? new Message("Tinggal " + ahead + " di depan anda" + (ticket.isBlank() ? "" : " · " + ticket),
                                "Sila kembali ke " + (station.isBlank() ? "stesen anda" : station) + (est.isBlank() ? "." : ". Anggaran " + est + " minit."))
                        : new Message(ahead + " ahead of you" + (ticket.isBlank() ? "" : " · " + ticket),
                                "Please head back to " + (station.isBlank() ? "your station" : station) + (est.isBlank() ? "." : ". About " + est + " minutes."));
            }
            case "CALLED" -> ms
                    ? new Message("Giliran anda sekarang" + (ticket.isBlank() ? "" : " · " + ticket), where.isBlank() ? "Sila ke kaunter." : "Sila ke " + where + ".")
                    : new Message("It is your turn" + (ticket.isBlank() ? "" : " · " + ticket), where.isBlank() ? "Please go to the counter." : "Please go to " + where + ".");
            case "RECALLED" -> ms
                    ? new Message("Panggilan semula" + (ticket.isBlank() ? "" : " · " + ticket), where.isBlank() ? "Sila ke kaunter sekarang." : "Sila ke " + where + " sekarang.")
                    : new Message("Called again" + (ticket.isBlank() ? "" : " · " + ticket), where.isBlank() ? "Please go to the counter now." : "Please go to " + where + " now.");
            case "VISIT_DONE" -> ms
                    ? new Message("Lawatan selesai", "Terima kasih. Beri penilaian anda di penjejak.")
                    : new Message("Visit complete", "Thank you. Rate your visit on the tracker.");
            default -> ms ? new Message("Giliran HSI", "Kemas kini giliran anda.") : new Message("HSI queue", "Your queue was updated.");
        };
    }

    /** The JSON the browser's service worker expects (Angular {@code SwPush}): a notification block with a click target. */
    public static Map<String, Object> payload(Message m, String kind, String language, String visitId, String url) {
        Map<String, Object> notification = new LinkedHashMap<>();
        notification.put("title", m.title());
        notification.put("body", m.body());
        notification.put("tag", "visit-" + visitId);
        notification.put("renotify", true);
        notification.put("lang", "en".equalsIgnoreCase(language) ? "en" : "ms");
        notification.put("icon", "/patient/icons/icon-192x192.png");
        notification.put("badge", "/patient/icons/icon-96x96.png");
        notification.put("vibrate", kind.equals("CALLED") || kind.equals("RECALLED") ? new int[] {220, 120, 220} : new int[] {120});
        notification.put("requireInteraction", kind.equals("CALLED") || kind.equals("RECALLED"));
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("kind", kind);
        data.put("url", url);
        data.put("onActionClick", Map.of("default", Map.of("operation", "openWindow", "url", url)));
        notification.put("data", data);
        return Map.of("notification", notification);
    }

    private static String name(Object stationName, boolean ms) {
        if (stationName instanceof Map<?, ?> m) {
            Object v = m.get(ms ? "ms" : "en");
            if (v == null) {
                v = m.get(ms ? "en" : "ms");
            }
            return str(v);
        }
        return str(stationName);
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
