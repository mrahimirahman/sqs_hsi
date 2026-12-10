package my.gov.moh.hqs.core.admin;

import my.gov.moh.hqs.core.shared.security.Hmac;

import java.util.Locale;

/**
 * The code printed in a location's poster QR (docs/spec/13 §1, SCR-10): derived from the server secret, so a poster
 * can be printed from the settings screen without a new column, and a guessed location code without the poster is
 * refused (403). Rotating the secret voids every poster.
 */
public final class PosterCodes {

    private PosterCodes() {
    }

    public static String code(String secret, String facility, String locationCode) {
        return Hmac.sha256Hex(secret, "poster:" + facility + ":" + locationCode.toUpperCase(Locale.ROOT)).substring(0, 10);
    }

    public static boolean matches(String secret, String facility, String locationCode, String presented) {
        return presented != null && code(secret, facility, locationCode).equalsIgnoreCase(presented.trim());
    }
}
