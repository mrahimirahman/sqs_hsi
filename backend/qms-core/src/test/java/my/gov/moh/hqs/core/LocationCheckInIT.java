package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.TokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phone check-in by location (API-P18, API-A24, V13; docs/spec/08 §4 "Location", §5 minimisation): the admin geofence,
 * GEOFENCE_DISABLED while the switch is off, LOW_ACCURACY, OUTSIDE_GEOFENCE with the distance, a verified fix that checks
 * in exactly like API-P15 (number at once, or the iPayment page where the location collects the fee), and no coordinate
 * ever stored. Every scenario sends its own X-Forwarded-For so the per-address limit of one does not touch the others.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class LocationCheckInIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final double LAT = 1.5338;
    private static final double LNG = 103.7928;
    /** Distinctive fix ~25 m from the centre, searched for afterwards in every table that could have kept it. */
    private static final double NEAR_LAT = 1.53402468;
    private static final double NEAR_LNG = 103.79291357;

    @Autowired HisDataService hisData;
    @Autowired TokenService tokens;
    @Autowired HqsProperties props;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private RestClient client;
    private String admin;

    @BeforeEach
    void setUp() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        admin = jwt("admin13", List.of("ADMIN"));
    }

    @AfterEach
    void switchOff() {
        putGeofence(admin, Map.of("enabled", false, "latitude", LAT, "longitude", LNG, "radius_m", 300));
        setSelfPayment(false);
    }

    @Test
    void adminGeofenceIsReadableAndChangedByAdminOnly() {
        Map<?, ?> g = client.get().uri("/admin/facility/geofence").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt("mgr13", List.of("MANAGEMENT")))
                .retrieve().body(Map.class);
        assertThat(g.get("enabled")).isEqualTo(false);
        assertThat(((Number) g.get("latitude")).doubleValue()).as("V13 seed (approximate)").isEqualTo(LAT);
        assertThat(((Number) g.get("longitude")).doubleValue()).isEqualTo(LNG);
        assertThat(g.get("radius_m")).isEqualTo(300);
        assertThat(g.get("max_accuracy_m")).isEqualTo(150);

        assertThat(putGeofence(jwt("mgr13", List.of("MANAGEMENT")), Map.of("enabled", true)).getStatusCode().value()).isEqualTo(403);
        assertThat(putGeofence(admin, Map.of("radius_m", 10)).getStatusCode().value()).isEqualTo(400);
        assertThat(putGeofence(admin, Map.of("latitude", 95.0)).getStatusCode().value()).isEqualTo(400);

        ResponseEntity<String> on = putGeofence(admin, Map.of("enabled", true, "radius_m", 250));
        assertThat(on.getStatusCode().value()).isEqualTo(200);
        assertThat(on.getBody()).contains("\"enabled\":true", "\"radius_m\":250");
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'config.facility.geofence' and target_id = 'HSI'", Integer.class))
                .isPositive();
    }

    @Test
    void disabledGeofenceRefusesWithConflict() {
        String token = appointmentToken("HSI41301", "AHMAD BIN DOLLAH", 10);
        Map status = client.get().uri("/public/location-check-in/" + token).retrieve().body(Map.class);
        assertThat(status.get("enabled")).isEqualTo(false);
        assertThat(status.get("eligible")).isEqualTo(true);

        ResponseEntity<String> r = post(token, fix(NEAR_LAT, NEAR_LNG, 20), "10.13.0.1");
        assertThat(r.getStatusCode().value()).isEqualTo(409);
        assertThat(r.getBody()).contains("GEOFENCE_DISABLED");
        assertThat(jdbc.queryForObject("select status from visit where patient_id = ? and service_date = ?", String.class,
                patientId("HSI41301"), today())).isEqualTo("PLANNED");
    }

    @Test
    void insideChecksInOutsideAndLowAccuracyDoNotAndNoCoordinateIsKept() {
        putGeofence(admin, Map.of("enabled", true, "latitude", LAT, "longitude", LNG, "radius_m", 300));
        String token = appointmentToken("HSI41302", "SITI BINTI RAHMAN", 10);
        UUID patient = patientId("HSI41302");
        String ip = "10.13.0.2";

        Map status = client.get().uri("/public/location-check-in/" + token).retrieve().body(Map.class);
        assertThat(status).containsEntry("enabled", true).containsEntry("eligible", true).containsEntry("radius_m", 300)
                .doesNotContainKeys("latitude", "longitude");

        // a 400 m fix: refused, the patient retries or goes to the kiosk
        ResponseEntity<String> vague = post(token, fix(NEAR_LAT, NEAR_LNG, 400), ip);
        assertThat(vague.getStatusCode().value()).isEqualTo(422);
        assertThat(vague.getBody()).contains("LOW_ACCURACY", "\"max_accuracy_m\":150");

        // ~2.2 km north (still in Johor Bahru): refused with the distance so the phone can say how far
        ResponseEntity<String> far = post(token, fix(LAT + 0.02, LNG, 15), ip);
        assertThat(far.getStatusCode().value()).isEqualTo(403);
        assertThat(far.getBody()).contains("OUTSIDE_GEOFENCE", "\"distance_m\":2220", "\"radius_m\":300");
        assertThat(jdbc.queryForObject("select status from visit where patient_id = ? and service_date = ?", String.class, patient, today()))
                .isEqualTo("PLANNED");

        // at the entrance: checked in like API-P15 (no fee at this location) and the tracker token comes back
        ResponseEntity<String> ok = post(token, fix(NEAR_LAT, NEAR_LNG, 18.4), ip);
        assertThat(ok.getStatusCode().value()).isEqualTo(201);
        Map<?, ?> body = json(ok.getBody());
        assertThat(String.valueOf(body.get("ticket"))).isNotBlank();
        assertThat(String.valueOf(body.get("tracker_token"))).startsWith("pt_");
        assertThat(ok.getBody()).doesNotContain("1.534", "103.792");
        UUID visitId = UUID.fromString(String.valueOf(body.get("visit_id")));
        assertThat(jdbc.queryForObject("select status from visit where id = ?", String.class, visitId)).isEqualTo("CHECKED_IN");
        assertThat(jdbc.queryForObject("select check_in_channel from visit where id = ?", String.class, visitId)).isEqualTo("SELF_QR");

        // pressing again: already checked in, with the tracker
        ResponseEntity<String> again = post(token, fix(NEAR_LAT, NEAR_LNG, 18.4), ip);
        assertThat(again.getStatusCode().value()).isEqualTo(409);
        assertThat(again.getBody()).contains("ALREADY_CHECKED_IN").as("no tracker token to a phone (docs/spec/08 §4)").doesNotContain("pt_");

        // what was kept: outcome, distance band, accuracy (rounded up to 10 m); never the position
        List<Map<String, Object>> rows = jdbc.queryForList(
                "select outcome, distance_bucket, accuracy_m, visit_id from location_check where appointment_id = (select id from appointment where his_appt_id = 'APPT-GEO-HSI41302') order by created_at");
        assertThat(rows).extracting(m -> m.get("outcome")).containsExactly("LOW_ACCURACY", "OUTSIDE_GEOFENCE", "VERIFIED");
        assertThat(rows).extracting(m -> m.get("distance_bucket")).containsExactly(null, "1000-5000", "0-100");
        assertThat(rows).extracting(m -> m.get("accuracy_m")).containsExactly(400, 20, 20);
        assertThat(rows.get(2).get("visit_id")).isEqualTo(visitId);
        List<String> columns = jdbc.queryForList("select column_name from information_schema.columns where table_name = 'location_check'", String.class);
        assertThat(columns).noneMatch(c -> c.contains("lat") || c.contains("lng") || c.contains("lon"));
        for (String sql : List.of("select coalesce(string_agg(l::text, ' '), '') from location_check l",
                "select coalesce(string_agg(a::text, ' '), '') from audit_log a",
                "select coalesce(string_agg(o.payload::text, ' '), '') from outbox_event o",
                "select coalesce(string_agg(v::text, ' '), '') from visit v")) {
            assertThat(jdbc.queryForObject(sql, String.class)).as(sql).doesNotContain("1.534024", "103.792913", "1.5538");
        }
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'visit.location_check' and after_state::text like '%0-100%'", Integer.class))
                .isPositive();
    }

    @Test
    void plannedVisitTokenAndSelfPaymentFollowThePosterPath() {
        putGeofence(admin, Map.of("enabled", true, "latitude", LAT, "longitude", LNG, "radius_m", 300));
        appointmentToken("HSI41303", "TAN MEI LING", 10);
        UUID patient = patientId("HSI41303");
        UUID planned = jdbc.queryForObject("select id from visit where patient_id = ? and service_date = ? and status = 'PLANNED'", UUID.class, patient, today());
        String visitToken = tokens.issueForVisit(planned, today(), "TEST");
        setSelfPayment(true);

        Map status = client.get().uri("/public/location-check-in/" + visitToken).retrieve().body(Map.class);
        assertThat(status).containsEntry("eligible", true).containsEntry("self_payment", true);

        // a wrong poster code counts as a failed attempt and is refused
        Map<String, Object> forged = new HashMap<>(fix(NEAR_LAT, NEAR_LNG, 20));
        forged.put("location_code", "REG-MAIN");
        forged.put("poster_code", "nope");
        assertThat(post(visitToken, forged, "10.13.0.3").getStatusCode().value()).isEqualTo(403);

        Map<String, Object> withPoster = new HashMap<>(fix(NEAR_LAT, NEAR_LNG, 20));
        withPoster.put("location_code", "REG-MAIN");
        withPoster.put("poster_code", PosterCodes.code(props.getSecurity().getJwtSecret(), props.getFacility(), "REG-MAIN"));
        ResponseEntity<String> pay = post(visitToken, withPoster, "10.13.0.3");
        assertThat(pay.getStatusCode().value()).as(pay.getBody()).isEqualTo(202);
        Map<?, ?> payment = (Map<?, ?>) json(pay.getBody()).get("payment");
        assertThat(payment.get("state")).isEqualTo("PENDING");
        assertThat(String.valueOf(payment.get("pay_url"))).isNotBlank();
        assertThat(jdbc.queryForObject("select outcome from location_check where visit_id = ?", String.class, planned)).isEqualTo("VERIFIED");
    }

    @Test
    void outsideAttemptsAreLimitedPerAddress() {
        putGeofence(admin, Map.of("enabled", true, "latitude", LAT, "longitude", LNG, "radius_m", 300));
        String token = appointmentToken("HSI41304", "RAVI A/L MUTHU", 10);
        String ip = "10.13.0.4";
        for (int i = 0; i < 5; i++) {
            assertThat(post(token, fix(LAT + 0.05, LNG, 10), ip).getStatusCode().value()).isEqualTo(403);
        }
        ResponseEntity<String> limited = post(token, fix(NEAR_LAT, NEAR_LNG, 10), ip);
        assertThat(limited.getStatusCode().value()).isEqualTo(429);
        assertThat(post(token, fix(NEAR_LAT, NEAR_LNG, 10), "10.13.0.5").getStatusCode().value()).as("another address").isEqualTo(201);
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------

    /** Patient with an appointment {@code inMinutes} from now (inside CHECK_IN_WINDOW_MIN), and a same-day lookup token. */
    private String appointmentToken(String mrn, String name, int inMinutes) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, null, name, LocalDate.of(1975, 3, 3), "F", "0123000000", Set.of()), "geo-" + mrn, Instant.now());
        hisData.upsertAppointment("APPT-GEO-" + mrn, mrn, "MED-OPD", Instant.now().plus(inMinutes, ChronoUnit.MINUTES), "SCHEDULED", "geo-a-" + mrn, Instant.now());
        UUID appt = jdbc.queryForObject("select id from appointment where his_appt_id = ?", UUID.class, "APPT-GEO-" + mrn);
        return tokens.issueForAppointment(appt, today(), "TEST");
    }

    private static Map<String, Object> fix(double lat, double lng, double accuracy) {
        return Map.of("latitude", lat, "longitude", lng, "accuracy_m", accuracy, "language", "ms");
    }

    private ResponseEntity<String> post(String token, Map<String, Object> body, String ip) {
        return client.post().uri("/public/location-check-in/" + token).header("X-Forwarded-For", ip).contentType(MediaType.APPLICATION_JSON)
                .body(body).retrieve().onStatus(s -> true, (q, r) -> { }).toEntity(String.class);
    }

    private ResponseEntity<String> putGeofence(String jwt, Map<String, Object> body) {
        return client.put().uri("/admin/facility/geofence").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON)
                .body(body).retrieve().onStatus(s -> true, (q, r) -> { }).toEntity(String.class);
    }

    private void setSelfPayment(boolean on) {
        Map<String, Object> regMain = new HashMap<>(Map.of("name_bm", "Dewan pendaftaran utama", "name_en", "Main registration hall",
                "own_numbering", false, "active", true, "self_payment_enabled", on));
        client.put().uri("/admin/issuing-locations/REG-MAIN").header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).contentType(MediaType.APPLICATION_JSON)
                .body(regMain).retrieve().toBodilessEntity();
    }

    private UUID patientId(String mrn) {
        return jdbc.queryForObject("select id from patient where mrn = ?", UUID.class, mrn);
    }

    private static LocalDate today() {
        return LocalDate.now(KL);
    }

    private static Map<?, ?> json(String body) {
        return JsonMapper.builder().build().readValue(body, Map.class);
    }

    private String jwt(String user, List<String> roles) {
        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", user, "roles", roles, "station_ids", List.of())).retrieve().body(Map.class);
        return String.valueOf(token.get("access_token"));
    }
}
