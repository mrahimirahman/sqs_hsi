package my.gov.moh.hqs.notify;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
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

    private static final ZoneId FACILITY_ZONE = ZoneId.of("Asia/Kuala_Lumpur");
    private static final DateTimeFormatter DMY = DateTimeFormatter.ofPattern("d/M/yyyy");

    public static Message build(String kind, String language, Map<String, Object> payload) {
        return build(kind, language, payload, LocalDate.now(FACILITY_ZONE));
    }

    /**
     * For a companion's browser (API-I02 {@code companion}): the same texts, except VISIT_DONE thanks without inviting a
     * rating, since only the patient rates the visit (API-P11).
     */
    public static Message build(String kind, String language, Map<String, Object> payload, boolean companion) {
        if (companion && "VISIT_DONE".equals(kind)) {
            return !"en".equalsIgnoreCase(language)
                    ? new Message("Lawatan selesai", "Lawatan pesakit telah selesai. Terima kasih.")
                    : new Message("Visit complete", "The patient's visit is complete. Thank you.");
        }
        return build(kind, language, payload);
    }

    /** {@code today} is the facility's date, so an appointment reminder can say "esok" / "tomorrow". */
    public static Message build(String kind, String language, Map<String, Object> payload, LocalDate today) {
        if ("APPOINTMENT_REMINDER".equals(kind)) {
            return reminder(!"en".equalsIgnoreCase(language), payload, today);
        }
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

    /**
     * Day-before appointment reminder (docs/spec/07 §3, §5): clinic, time and the check-in link; never a name, MRN or
     * diagnosis. BM: "Peringatan: temujanji anda di Klinik Ortopedik esok jam 09:30. Daftar masuk dari telefon: {link}".
     * With the generic landing link (no self check-in location) the last sentence points to the queue app instead.
     */
    private static Message reminder(boolean ms, Map<String, Object> payload, LocalDate today) {
        String station = name(payload.get("station_name"), ms);
        String time = str(payload.get("appointment_time"));
        String link = str(payload.get("link"));
        boolean daftar = !"LANDING".equals(str(payload.get("link_kind")));
        int count = payload.get("appointment_count") instanceof Number n ? n.intValue() : 1;
        String when = when(ms, str(payload.get("service_date")), today);
        String clinic = station.isBlank() ? (ms ? "hospital" : "the hospital") : station;
        String first;
        if (ms) {
            first = count > 1
                    ? "Peringatan: " + count + " temujanji anda " + when + ", yang pertama di " + clinic + " jam " + time + "."
                    : "Peringatan: temujanji anda di " + clinic + " " + when + " jam " + time + ".";
        } else {
            first = count > 1
                    ? "Reminder: you have " + count + " appointments " + when + ", the first at " + clinic + " at " + time + "."
                    : "Reminder: your appointment at " + clinic + " is " + when + " at " + time + ".";
        }
        String then = link.isBlank() ? "" : " " + (daftar ? (ms ? "Daftar masuk dari telefon: " : "Check in from your phone: ")
                : (ms ? "Buka aplikasi giliran: " : "Open the queue app: ")) + link;
        return new Message(ms ? "Peringatan temujanji" : "Appointment reminder", first + then);
    }

    private static String when(boolean ms, String serviceDate, LocalDate today) {
        try {
            LocalDate d = LocalDate.parse(serviceDate);
            if (d.equals(today.plusDays(1))) {
                return ms ? "esok" : "tomorrow";
            }
            if (d.equals(today)) {
                return ms ? "hari ini" : "today";
            }
            return (ms ? "pada " : "on ") + DMY.format(d);
        } catch (DateTimeParseException | NullPointerException e) {
            return ms ? "esok" : "tomorrow";
        }
    }

    /** The JSON the browser's service worker expects (Angular {@code SwPush}): a notification block with a click target. */
    public static Map<String, Object> payload(Message m, String kind, String language, String visitId, String url) {
        Map<String, Object> notification = new LinkedHashMap<>();
        notification.put("title", m.title());
        notification.put("body", m.body());
        notification.put("tag", ("APPOINTMENT_REMINDER".equals(kind) ? "reminder-" : "visit-") + visitId);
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
