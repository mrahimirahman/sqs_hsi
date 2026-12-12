package my.gov.moh.hqs.core.admin;

/**
 * Phone check-in by location (docs/spec/08 §4 "Location", API-P18): is a one-shot browser fix inside the facility's
 * circle? Pure arithmetic, no state; the coordinates passed in are never kept (docs/spec/08 §5).
 *
 * <p>A fix counts as inside when {@code distance <= radius + accuracy}: the browser's reported accuracy is the radius of
 * its own uncertainty, so a patient at the entrance with a 60 m fix is not refused for being "310 m" away. Fixes less
 * precise than {@link #MAX_ACCURACY_M} are refused outright (the tolerance would swallow the radius); the patient retries
 * or uses the kiosk.
 */
public final class Geofence {

    /** {@code GEOFENCE_RADIUS_M} (docs/spec/08 §1). */
    public static final int DEFAULT_RADIUS_M = 300;
    /** Fixes reporting a worse accuracy than this are refused with LOW_ACCURACY. */
    public static final int MAX_ACCURACY_M = 150;
    public static final int MIN_RADIUS_M = 50;
    public static final int MAX_RADIUS_M = 2000;

    private static final double EARTH_RADIUS_M = 6_371_008.8; // mean radius (IUGG)

    public enum Outcome { VERIFIED, OUTSIDE_GEOFENCE, LOW_ACCURACY }

    /** {@code distanceM} is rounded to 10 m for display; {@code distanceBucket} is the only form ever stored. */
    public record Result(Outcome outcome, long distanceM, String distanceBucket, int accuracyM) {
        public boolean inside() {
            return outcome == Outcome.VERIFIED;
        }
    }

    private Geofence() {
    }

    /** Great-circle distance in metres (haversine). */
    public static double distanceM(double lat1, double lng1, double lat2, double lng2) {
        double phi1 = Math.toRadians(lat1);
        double phi2 = Math.toRadians(lat2);
        double dPhi = Math.toRadians(lat2 - lat1);
        double dLambda = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dPhi / 2) * Math.sin(dPhi / 2)
                + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
        return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    public static Result evaluate(double centreLat, double centreLng, int radiusM, double lat, double lng, double accuracyM) {
        int accuracy = (int) Math.round(Math.ceil(accuracyM / 10.0) * 10);
        if (!(accuracyM > 0) || accuracyM > MAX_ACCURACY_M) {
            return new Result(Outcome.LOW_ACCURACY, -1, null, accuracy);
        }
        double d = distanceM(centreLat, centreLng, lat, lng);
        long shown = Math.round(d / 10.0) * 10;
        boolean inside = d <= radiusM + accuracyM;
        return new Result(inside ? Outcome.VERIFIED : Outcome.OUTSIDE_GEOFENCE, shown, bucket(d), accuracy);
    }

    /** Coarse distance band kept in the record instead of the position: 100 m bands to 1 km, then 1–5 km and 5 km+. */
    public static String bucket(double distanceM) {
        if (distanceM < 1000) {
            int lo = (int) (Math.floor(distanceM / 100) * 100);
            return lo + "-" + (lo + 100);
        }
        return distanceM < 5000 ? "1000-5000" : "5000+";
    }

    public static boolean validLatLng(Double lat, Double lng) {
        return lat != null && lng != null && Double.isFinite(lat) && Double.isFinite(lng)
                && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
    }
}
