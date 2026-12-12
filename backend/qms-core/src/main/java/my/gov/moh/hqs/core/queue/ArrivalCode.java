package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.shared.web.ApiException;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * What a counter scanner (or a clerk's keyboard) sends for an arrival (REQ-43): the ticket QR, which carries the
 * tracker URL or the bare patient token, or a typed ticket number such as {@code A0003}.
 */
public record ArrivalCode(Kind kind, String value) {

    public enum Kind { TOKEN, TICKET }

    private static final Pattern TICKET = Pattern.compile("[A-Z]{1,4}[0-9]{3,6}");

    public static ArrivalCode parse(String raw) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) {
            throw ApiException.validation("qr_payload is required");
        }
        int t = s.lastIndexOf("/t/");
        if (t >= 0) {
            s = s.substring(t + 3);
        }
        int cut = indexOfAny(s, "?#/ ");
        if (cut >= 0) {
            s = s.substring(0, cut);
        }
        // pc_ (a companion link) is recognised so the counter is told why it does not admit anyone
        if (s.startsWith("pt_") || s.startsWith("pa_") || s.startsWith("pc_")) {
            return new ArrivalCode(Kind.TOKEN, s);
        }
        String ticket = s.toUpperCase(Locale.ROOT);
        if (TICKET.matcher(ticket).matches()) {
            return new ArrivalCode(Kind.TICKET, ticket);
        }
        throw ApiException.validation("Not a queue QR code or ticket number");
    }

    private static int indexOfAny(String s, String chars) {
        int best = -1;
        for (char c : chars.toCharArray()) {
            int i = s.indexOf(c);
            if (i >= 0 && (best < 0 || i < best)) {
                best = i;
            }
        }
        return best;
    }
}
