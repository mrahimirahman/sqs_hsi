package my.gov.moh.hqs.core.shared.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** SHA-256 helpers for tokens, device keys and IC numbers (docs/spec/08). */
public final class Hashing {

    private Hashing() {
    }

    public static String sha256Hex(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** IC numbers are hashed with a per-facility salt so the raw value never reaches the database (REQ-37). */
    public static String icHash(String facility, String ic) {
        String normalised = ic == null ? "" : ic.replaceAll("[^0-9A-Za-z]", "").toUpperCase();
        return sha256Hex(facility + ":" + normalised);
    }
}
