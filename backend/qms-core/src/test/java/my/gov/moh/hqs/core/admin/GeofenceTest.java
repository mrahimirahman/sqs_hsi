package my.gov.moh.hqs.core.admin;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/** Haversine distance and the inside / outside / low-accuracy decision of phone check-in by location (API-P18). */
class GeofenceTest {

    private static final double LAT = 1.5338;
    private static final double LNG = 103.7928;

    @Test
    void haversineMatchesKnownDistances() {
        assertThat(Geofence.distanceM(LAT, LNG, LAT, LNG)).isZero();
        // one degree of latitude is ~111.2 km on the mean sphere
        assertThat(Geofence.distanceM(0, 0, 1, 0)).isCloseTo(111_195, within(5.0));
        // at the equator one degree of longitude is the same
        assertThat(Geofence.distanceM(0, 103, 0, 104)).isCloseTo(111_195, within(5.0));
        // Johor Bahru (HSI, approx) to Kuala Lumpur (KLCC 3.1579, 101.7116): ~293 km great circle
        assertThat(Geofence.distanceM(LAT, LNG, 3.1579, 101.7116) / 1000).isCloseTo(293, within(6.0));
        // symmetric
        assertThat(Geofence.distanceM(LAT, LNG, 1.54, 103.80)).isCloseTo(Geofence.distanceM(1.54, 103.80, LAT, LNG), within(1e-6));
        // 0.001° of latitude ≈ 111 m
        assertThat(Geofence.distanceM(LAT, LNG, LAT + 0.001, LNG)).isCloseTo(111.2, within(0.5));
    }

    @Test
    void insideWhenDistanceWithinRadiusPlusAccuracy() {
        // ~222 m north, 20 m fix, radius 300 → inside
        Geofence.Result near = Geofence.evaluate(LAT, LNG, 300, LAT + 0.002, LNG, 20);
        assertThat(near.outcome()).isEqualTo(Geofence.Outcome.VERIFIED);
        assertThat(near.distanceM()).isEqualTo(220);
        assertThat(near.distanceBucket()).isEqualTo("200-300");
        assertThat(near.accuracyM()).isEqualTo(20);

        // ~334 m away: outside 300 with a 10 m fix, inside with a 50 m fix (tolerance)
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT + 0.003, LNG, 10).outcome()).isEqualTo(Geofence.Outcome.OUTSIDE_GEOFENCE);
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT + 0.003, LNG, 50).outcome()).isEqualTo(Geofence.Outcome.VERIFIED);

        Geofence.Result far = Geofence.evaluate(LAT, LNG, 300, LAT + 0.02, LNG, 15);
        assertThat(far.outcome()).isEqualTo(Geofence.Outcome.OUTSIDE_GEOFENCE);
        assertThat(far.distanceM()).isEqualTo(2220);
        assertThat(far.distanceBucket()).isEqualTo("1000-5000");
    }

    @Test
    void lowAccuracyIsRefusedWhateverTheDistance() {
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, 151).outcome()).isEqualTo(Geofence.Outcome.LOW_ACCURACY);
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, 2000).distanceBucket()).isNull();
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, Double.NaN).outcome()).isEqualTo(Geofence.Outcome.LOW_ACCURACY);
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, 0).outcome()).isEqualTo(Geofence.Outcome.LOW_ACCURACY);
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, 150).outcome()).isEqualTo(Geofence.Outcome.VERIFIED);
        assertThat(Geofence.evaluate(LAT, LNG, 300, LAT, LNG, 33.2).accuracyM()).isEqualTo(40);
    }

    @Test
    void bucketsAreCoarse() {
        assertThat(Geofence.bucket(0)).isEqualTo("0-100");
        assertThat(Geofence.bucket(99.9)).isEqualTo("0-100");
        assertThat(Geofence.bucket(100)).isEqualTo("100-200");
        assertThat(Geofence.bucket(999)).isEqualTo("900-1000");
        assertThat(Geofence.bucket(4999)).isEqualTo("1000-5000");
        assertThat(Geofence.bucket(80_000)).isEqualTo("5000+");
    }

    @Test
    void validatesCoordinates() {
        assertThat(Geofence.validLatLng(LAT, LNG)).isTrue();
        assertThat(Geofence.validLatLng(91.0, LNG)).isFalse();
        assertThat(Geofence.validLatLng(LAT, -181.0)).isFalse();
        assertThat(Geofence.validLatLng(null, LNG)).isFalse();
        assertThat(Geofence.validLatLng(Double.NaN, LNG)).isFalse();
    }
}
