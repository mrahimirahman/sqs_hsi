package my.gov.moh.hqs.core.notification;

import my.gov.moh.hqs.core.TestcontainersConfig;
import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.TokenService;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The day-before appointment reminder (docs/spec/07 §3, V12): the patient-level subscription registered with a visit
 * token (API-P17), the run for tomorrow (API-A23) with one reminder per patient and date, the outbox message without
 * identity, the worker's view by reminder id (API-I04) and its outcome report (API-I03). Runs are made with
 * {@code ignore_quiet_hours} so the test does not depend on the time of day; the scheduler is slowed down in the test
 * profile.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class ReminderIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final String KEY = "dev-integration-key";

    @Autowired HisDataService hisData;
    @Autowired TokenService tokens;
    @Autowired HqsProperties props;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private RestClient client;
    private String admin;

    @BeforeEach
    void client() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        admin = jwt("admin7", List.of("ADMIN"));
    }

    @Test
    void remindsTomorrowsPatientsOnceWithoutIdentity() {
        LocalDate today = LocalDate.now(KL);
        LocalDate tomorrow = today.plusDays(1);
        // Aminah: one orthopaedic appointment tomorrow at 09:30; Badrul: two tomorrow (eye 08:15 first); Chong: the day after
        patient("HSI30901", "800101015901", "AMINAH BINTI YUSOF");
        patient("HSI30902", "810202015902", "BADRUL BIN HAMID");
        patient("HSI30903", "820303015903", "CHONG AH KOW");
        hisData.upsertAppointment("APPT-RM-1", "HSI30901", "ORT-OPD", at(tomorrow, 9, 30), "SCHEDULED", "rm-1", Instant.now());
        hisData.upsertAppointment("APPT-RM-2", "HSI30902", "MED-OPD", at(tomorrow, 10, 0), "CONFIRMED", "rm-2", Instant.now());
        hisData.upsertAppointment("APPT-RM-3", "HSI30902", "EYE-OPD", at(tomorrow, 8, 15), "SCHEDULED", "rm-3", Instant.now());
        hisData.upsertAppointment("APPT-RM-4", "HSI30903", "ORT-OPD", at(tomorrow.plusDays(1), 9, 0), "SCHEDULED", "rm-4", Instant.now());
        UUID aminah = patientId("HSI30901");
        UUID badrul = patientId("HSI30902");
        UUID chong = patientId("HSI30903");

        // API-P17: "Ingatkan saya" on the tracker stores the browser against the patient; the answer carries no patient id
        String token = tokens.issueForVisit(plannedVisit(aminah, tomorrow), tomorrow, "TEST");
        Map<String, Object> sub = Map.of("endpoint", "https://push.example/rm/aminah-1", "keys", Map.of("p256dh", "BPk", "auth", "au"), "language", "en");
        ResponseEntity<Map> created = client.post().uri("/public/visits/" + token + "/reminder-subscription").contentType(MediaType.APPLICATION_JSON)
                .body(sub).retrieve().toEntity(Map.class);
        assertThat(created.getStatusCode().value()).isEqualTo(201);
        assertThat(created.getBody()).containsEntry("reminders", true).containsEntry("language", "en").doesNotContainKeys("patient_id", "visit_id", "mrn");
        assertThat(client.post().uri("/public/visits/" + token + "/reminder-subscription").contentType(MediaType.APPLICATION_JSON).body(sub)
                .retrieve().toEntity(Map.class).getStatusCode().value()).as("same browser again").isEqualTo(200);
        assertThat(jdbc.queryForObject("select count(*) from patient_push_subscription where patient_id = ?", Integer.class, aminah)).isEqualTo(1);
        // at most 5 browsers per patient; DELETE removes one
        for (int i = 2; i <= 5; i++) {
            client.post().uri("/public/visits/" + token + "/reminder-subscription").contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("endpoint", "https://push.example/rm/aminah-" + i, "keys", Map.of("p256dh", "k", "auth", "a"))).retrieve().toBodilessEntity();
        }
        ResponseEntity<String> sixth = client.post().uri("/public/visits/" + token + "/reminder-subscription").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("endpoint", "https://push.example/rm/aminah-6", "keys", Map.of("p256dh", "k", "auth", "a")))
                .retrieve().onStatus(s -> true, (q, r) -> { }).toEntity(String.class);
        assertThat(sixth.getStatusCode().value()).isEqualTo(409);
        assertThat(sixth.getBody()).contains("TOO_MANY_SUBSCRIPTIONS");
        for (int i = 2; i <= 5; i++) {
            assertThat(client.method(org.springframework.http.HttpMethod.DELETE).uri("/public/visits/" + token + "/reminder-subscription")
                    .contentType(MediaType.APPLICATION_JSON).body(Map.of("endpoint", "https://push.example/rm/aminah-" + i)).retrieve().toBodilessEntity()
                    .getStatusCode().value()).isEqualTo(204);
        }
        assertThat(jdbc.queryForObject("select count(*) from patient_push_subscription where patient_id = ?", Integer.class, aminah)).isEqualTo(1);

        // only ADMIN runs it; not for a past date
        assertThat(status(client.post().uri("/admin/reminders/run?ignore_quiet_hours=true").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt("mgr7", List.of("MANAGEMENT")))))
                .isEqualTo(403);
        assertThat(status(client.post().uri("/admin/reminders/run?ignore_quiet_hours=true&date=" + today.minusDays(1)).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin)))
                .isEqualTo(400);

        // API-A23 run for tomorrow (the default date)
        Map<?, ?> run = runNow(null);
        assertThat(run.get("service_date")).isEqualTo(tomorrow.toString());
        UUID forAminah = reminderOf(aminah, tomorrow);
        UUID forBadrul = reminderOf(badrul, tomorrow);
        assertThat(objects(run.get("reminder_ids"))).contains(forAminah.toString(), forBadrul.toString());
        assertThat(jdbc.queryForObject("select count(*) from reminder_sent where patient_id = ?", Integer.class, chong)).as("the day after: not yet").isZero();
        assertThat(jdbc.queryForObject("select appointment_count from reminder_sent where id = ?", Integer.class, forBadrul)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'notification.reminders.run' and target_id = ?", Integer.class,
                tomorrow.toString())).isPositive();

        // idempotent: a second run (or the scheduler) sends nothing new to the same patients
        Map<?, ?> again = runNow(tomorrow);
        assertThat(objects(again.get("reminder_ids"))).doesNotContain(forAminah.toString(), forBadrul.toString());
        assertThat((Integer) again.get("already_sent")).isGreaterThanOrEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from reminder_sent where patient_id in (?, ?)", Integer.class, aminah, badrul)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from outbox_event where event_type = 'qms.notify.appointment_reminder' and aggregate_id = ?",
                Integer.class, forAminah.toString())).isEqualTo(1);

        // the message: clinic, time and the phone check-in link with the registration hall's poster code; no identity (spec/08 §6)
        String payload = jdbc.queryForObject("select payload::text from outbox_event where event_type = 'qms.notify.appointment_reminder' and aggregate_id = ?",
                String.class, forAminah.toString());
        String poster = PosterCodes.code(props.getSecurity().getJwtSecret(), props.getFacility(), "REG-MAIN");
        assertThat(payload).contains("Klinik Ortopedik", "Orthopaedic clinic", "\"09:30\"", tomorrow.toString(),
                "/daftar?lokasi=REG-MAIN&kod=" + poster, "\"DAFTAR\"", "APPOINTMENT_REMINDER");
        assertThat(payload).doesNotContain("HSI30901", "AMINAH", "800101015901", aminah.toString(), "patient", "mrn", "phone", "0123456789");
        assertThat(jdbc.queryForObject("select station_id is null and visit_id is null from outbox_event where aggregate_id = ?", Boolean.class,
                forAminah.toString())).as("never on an SSE stream").isTrue();
        String badrulPayload = jdbc.queryForObject("select payload::text from outbox_event where aggregate_id = ?", String.class, forBadrul.toString());
        assertThat(badrulPayload).as("earliest of the two").contains("Klinik Mata", "\"08:15\"");

        // API-I04: the worker reads the patient-level subscriptions by reminder id; integration key required; no patient id
        assertThat(status(client.get().uri("/integration/reminder-subscriptions?reminder_id=" + forAminah))).isIn(401, 403);
        List<?> subs = client.get().uri("/integration/reminder-subscriptions?reminder_id=" + forAminah).header("X-Integration-Key", KEY).retrieve().body(List.class);
        assertThat(subs).hasSize(1);
        Map<?, ?> s0 = (Map<?, ?>) subs.get(0);
        assertThat(s0.get("endpoint")).isEqualTo("https://push.example/rm/aminah-1");
        assertThat(s0.get("language")).isEqualTo("en");
        assertThat(new java.util.ArrayList<Object>(s0.keySet())).doesNotContain("patient_id", "visit_id");
        assertThat(client.get().uri("/integration/reminder-subscriptions?reminder_id=" + forBadrul).header("X-Integration-Key", KEY).retrieve().body(List.class)).isEmpty();

        // API-I03 with reminder_id: SENT is logged; GONE removes the patient-level subscription
        Map<String, Object> outcome = new HashMap<>(Map.of("reminder_id", forAminah.toString(), "kind", "APPOINTMENT_REMINDER", "channel", "PUSH",
                "status", "SENT", "subscription_id", String.valueOf(s0.get("id")), "detail", "HTTP 201"));
        client.post().uri("/integration/notifications").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON).body(outcome).retrieve().toBodilessEntity();
        assertThat(jdbc.queryForObject("select last_used_at is not null from patient_push_subscription where id = ?::uuid", Boolean.class, String.valueOf(s0.get("id"))))
                .isTrue();
        client.post().uri("/integration/notifications").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("reminder_id", forBadrul.toString(), "kind", "APPOINTMENT_REMINDER", "channel", "PUSH", "status", "SUPPRESSED",
                        "detail", "no reminder subscription; SMS not available")).retrieve().toBodilessEntity();

        // API-A23 list: clinic, time, link kind and outcomes; no patient identity
        String listJson = client.get().uri("/admin/reminders?date=" + tomorrow).header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt("mgr8", List.of("MANAGEMENT")))
                .retrieve().body(String.class);
        assertThat(listJson).doesNotContain("HSI30901", "AMINAH", aminah.toString(), "patient_id");
        List<?> rows = client.get().uri("/admin/reminders?date=" + tomorrow).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).retrieve().body(List.class);
        Map<?, ?> row = rows.stream().map(r -> (Map<?, ?>) r).filter(r -> forAminah.toString().equals(r.get("id"))).findFirst().orElseThrow();
        assertThat(row.get("appointment_time")).isEqualTo("09:30");
        assertThat(((Map<?, ?>) row.get("station")).get("name_ms")).isEqualTo("Klinik Ortopedik");
        assertThat(row.get("link_kind")).isEqualTo("DAFTAR");
        assertThat(row.get("location_code")).isEqualTo("REG-MAIN");
        assertThat(row.get("subscriptions")).isEqualTo(1);
        assertThat(row.get("triggered_by")).isEqualTo("ADMIN");
        assertThat(objects(row.get("outcomes")).stream().<Object>map(o -> ((Map<?, ?>) o).get("status")).toList()).containsExactly("SENT");

        client.post().uri("/integration/notifications").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("reminder_id", forAminah.toString(), "kind", "APPOINTMENT_REMINDER", "channel", "PUSH", "status", "GONE",
                        "subscription_id", String.valueOf(s0.get("id")), "detail", "HTTP 410")).retrieve().toBodilessEntity();
        assertThat(jdbc.queryForObject("select count(*) from patient_push_subscription where patient_id = ?", Integer.class, aminah)).isZero();
    }

    @Test
    void scheduleWaitsForReminderHourAndQuietHours() {
        LocalTime nine = LocalTime.of(9, 0);
        LocalTime start = LocalTime.of(22, 0);
        LocalTime end = LocalTime.of(7, 0);
        assertThat(ReminderService.isDue(LocalTime.of(8, 59), nine, start, end)).isFalse();
        assertThat(ReminderService.isDue(LocalTime.of(9, 0), nine, start, end)).isTrue();
        assertThat(ReminderService.isDue(LocalTime.of(21, 59), nine, start, end)).isTrue();
        assertThat(ReminderService.isDue(LocalTime.of(22, 0), nine, start, end)).isFalse();
        assertThat(ReminderService.inQuietHours(LocalTime.of(23, 30), start, end)).isTrue();
        assertThat(ReminderService.inQuietHours(LocalTime.of(6, 59), start, end)).isTrue();
        assertThat(ReminderService.inQuietHours(LocalTime.of(7, 0), start, end)).isFalse();
        assertThat(ReminderService.inQuietHours(LocalTime.of(13, 0), LocalTime.of(12, 0), LocalTime.of(14, 0))).isTrue();
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private Map<?, ?> runNow(LocalDate date) {
        return client.post().uri("/admin/reminders/run?ignore_quiet_hours=true" + (date == null ? "" : "&date=" + date))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).retrieve().body(Map.class);
    }

    private void patient(String mrn, String ic, String name) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, ic, name, LocalDate.of(1980, 1, 1), "F", "0123456789", Set.of()), "rm-" + mrn, Instant.now());
    }

    private static Instant at(LocalDate date, int h, int m) {
        return date.atTime(h, m).atZone(KL).toInstant();
    }

    private UUID patientId(String mrn) {
        return jdbc.queryForObject("select id from patient where mrn = ?", UUID.class, mrn);
    }

    private UUID plannedVisit(UUID patientId, LocalDate date) {
        return jdbc.queryForObject("select id from visit where patient_id = ? and service_date = ? and status = 'PLANNED'", UUID.class, patientId, date);
    }

    private UUID reminderOf(UUID patientId, LocalDate date) {
        return jdbc.queryForObject("select id from reminder_sent where patient_id = ? and service_date = ?", UUID.class, patientId, date);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> objects(Object list) {
        return (List<Object>) list;
    }

    private static int status(RestClient.RequestHeadersSpec<?> spec) {
        return spec.retrieve().onStatus(s -> true, (q, r) -> { }).toBodilessEntity().getStatusCode().value();
    }

    private String jwt(String user, List<String> roles) {
        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", user, "roles", roles, "station_ids", List.of())).retrieve().body(Map.class);
        return String.valueOf(token.get("access_token"));
    }
}
