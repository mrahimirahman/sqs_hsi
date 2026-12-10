package my.gov.moh.hqs.core.payment;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;

/** HMAC-SHA256 of a callback body, hex encoded, as the mock gateway signs it (the real iPayment scheme is OQ-22). */
public final class Hmac {

    private Hmac() {
    }

    public static String sha256Hex(String secret, String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public static boolean matches(String secret, String body, String signature) {
        if (signature == null || signature.isBlank()) {
            return false;
        }
        byte[] expected = sha256Hex(secret, body).getBytes(StandardCharsets.UTF_8);
        byte[] given = signature.trim().toLowerCase().getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expected, given);
    }
}
