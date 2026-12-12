package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import my.gov.moh.hqs.core.queue.QueueService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Companion tracking (V14): the patient shares a read-only tracker link with a family member. Create, list and revoke
 * under the visit token only; the companion reads the tracker and stream with {@code role: "companion"}, may register
 * Web Push for the visit, and gets 403 COMPANION_READ_ONLY on every endpoint that acts for the patient. A revoked link
 * answers 404 LINK_REVOKED, an expired one 410; at most COMPANION_MAX (2) active links per visit.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class CompanionIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final Actor COUNTER = new Actor(Actor.Type.STAFF, "svc", "clerk1", "REG-C2", List.of("COUNTER"), List.of(), "t");

    @Autowired HisDataService hisData;
    @Autowired VisitService visits;
    @Autowired QueueService queue;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private RestClient client;
    private final List<UUID> created = new java.util.ArrayList<>();

    @BeforeEach
    void client() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
    }

    /** Leave the orthopaedic queue as it was: the other ITs share the database and call from it. */
    @AfterEach
    void cleanUp() {
        created.forEach(v -> queue.cancelLive(v, COUNTER));
        created.clear();
    }

    @Test
    void patientSharesAReadOnlyLinkAndRevokesIt() throws Exception {
        VisitService.CheckInResult r = checkIn("HSI40101", "600101015901", "ZAINAB BINTI ISMAIL");
        String patient = r.trackerToken();

        // create: 201 with the share URL /t/<companion token>; the URL is the only place the secret ever appears
        ResponseEntity<Map> created = post("/public/visits/" + patient + "/companions", null);
        assertThat(created.getStatusCode().value()).isEqualTo(201);
        Map<?, ?> link = created.getBody();
        String shareUrl = String.valueOf(link.get("share_url"));
        assertThat(shareUrl).contains("/t/pc_");
        assertThat(link.get("companion_max")).isEqualTo(2);
        assertThat(link.keySet().stream().map(String::valueOf).toList()).doesNotContain("visit_id", "patient", "mrn");
        String companion = shareUrl.substring(shareUrl.lastIndexOf("/t/") + 3);
        String companionId = String.valueOf(link.get("companion_id"));
        // same expiry as the visit token; stored hashed with scope COMPANION
        assertThat(jdbc.queryForObject("select count(*) from patient_token where scope = 'COMPANION' and id = ?::uuid and expires_at = "
                + "(select max(expires_at) from patient_token where scope = 'VISIT' and visit_id = ?)", Integer.class, companionId, r.visit().getId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from patient_token where token_hash = ?", Integer.class, companion)).as("never stored raw").isZero();

        // the companion reads the tracker: same ticket and journey, role companion, masked name only
        Map<?, ?> seen = client.get().uri("/public/visits/" + companion).retrieve().body(Map.class);
        assertThat(seen.get("role")).isEqualTo("companion");
        assertThat(seen.get("ticket")).isEqualTo(r.visit().getTicketNo());
        assertThat((List<?>) seen.get("journey")).isNotEmpty();
        Map<?, ?> person = (Map<?, ?>) seen.get("patient");
        assertThat(person.get("masked_name")).isNotNull();
        assertThat(person.get("name")).isNull();
        assertThat(person.get("age")).isNull();
        assertThat(person.get("mrn")).isNull();
        String raw = client.get().uri("/public/visits/" + companion).retrieve().body(String.class);
        assertThat(raw).doesNotContain("HSI40101", "600101015901", "ZAINAB BINTI ISMAIL");
        assertThat(client.get().uri("/public/visits/" + patient).retrieve().body(Map.class).get("role")).isEqualTo("patient");
        // and the stream (API-P04)
        assertThat(streamStatus(companion)).isEqualTo(200);

        // list: one active link, no URL or hash
        Map<?, ?> list = client.get().uri("/public/visits/" + patient + "/companions").retrieve().body(Map.class);
        assertThat(list.get("active")).isEqualTo(1);
        Map<?, ?> item = (Map<?, ?>) ((List<?>) list.get("items")).get(0);
        assertThat(item.get("companion_id")).isEqualTo(companionId);
        assertThat(item.get("active")).isEqualTo(true);
        assertThat(item.get("push_subscribed")).isEqualTo(false);
        assertThat(item.keySet().stream().map(String::valueOf).toList()).doesNotContain("share_url", "token_hash");

        // the companion's phone buzzes too: Web Push for the visit with the companion flag
        ResponseEntity<Map> sub = post("/public/visits/" + companion + "/push-subscription",
                Map.of("endpoint", "https://push.example/companion-1", "keys", Map.of("p256dh", "k", "auth", "a"), "language", "ms"));
        assertThat(sub.getStatusCode().value()).isEqualTo(201);
        assertThat(jdbc.queryForObject("select companion_token_id::text from push_subscription where endpoint = 'https://push.example/companion-1'",
                String.class)).isEqualTo(companionId);
        assertThat(jdbc.queryForObject("select tracker_url from push_subscription where endpoint = 'https://push.example/companion-1'", String.class))
                .as("the notification opens the companion's own link").endsWith("/t/" + companion);
        Map<?, ?> listed = (Map<?, ?>) ((List<?>) client.get().uri("/public/visits/" + patient + "/companions").retrieve().body(Map.class).get("items")).get(0);
        assertThat(listed.get("push_subscribed")).isEqualTo(true);

        // audited with the link id only
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'companion.create' and target_id = ?", Integer.class,
                r.visit().getId().toString())).isEqualTo(1);

        // revoke: 204, the holder gets 404 LINK_REVOKED, its push subscription is gone; revoking again is harmless
        assertThat(delete("/public/visits/" + patient + "/companions/" + companionId)).isEqualTo(204);
        ResponseEntity<String> after = get("/public/visits/" + companion);
        assertThat(after.getStatusCode().value()).isEqualTo(404);
        assertThat(after.getBody()).contains("LINK_REVOKED");
        assertThat(streamStatus(companion)).isEqualTo(404);
        assertThat(jdbc.queryForObject("select count(*) from push_subscription where endpoint = 'https://push.example/companion-1'", Integer.class)).isZero();
        assertThat(delete("/public/visits/" + patient + "/companions/" + companionId)).isEqualTo(204);
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'companion.revoke' and target_id = ?", Integer.class,
                r.visit().getId().toString())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select revoked_at is not null from patient_token where id = ?::uuid", Boolean.class, companionId)).isTrue();
        String audit = jdbc.queryForObject("select string_agg(coalesce(after_state::text, '') || coalesce(before_state::text, ''), ' ') from audit_log "
                + "where action like 'companion.%' and target_id = ?", String.class, r.visit().getId().toString());
        assertThat(audit).contains(companionId).doesNotContain("HSI40101", "ZAINAB", companion);
        Map<?, ?> afterList = client.get().uri("/public/visits/" + patient + "/companions").retrieve().body(Map.class);
        assertThat(afterList.get("active")).isEqualTo(0);
        assertThat(((Map<?, ?>) ((List<?>) afterList.get("items")).get(0)).get("revoked_at")).isNotNull();

        // an unknown id of another visit's link: 404
        assertThat(delete("/public/visits/" + patient + "/companions/" + UUID.randomUUID())).isEqualTo(404);
    }

    @Test
    void companionIsReadOnlyEverywhere() {
        VisitService.CheckInResult r = checkIn("HSI40102", "610101015902", "ROSLAN BIN DAUD");
        String companion = companionOf(r.trackerToken());
        Map<String, Object> keys = Map.of("endpoint", "https://push.example/ro-1", "keys", Map.of("p256dh", "k", "auth", "a"));

        assertForbidden(post("/public/visits/" + companion + "/presence", Map.of("presence", "VIRTUAL")));
        assertForbidden(post("/public/visits/" + companion + "/on-my-way", null));
        assertForbidden(post("/public/visits/" + companion + "/feedback", Map.of("score", 5)));
        assertForbidden(post("/public/visits/" + companion + "/reminder-subscription", keys));
        assertForbidden(exchange(HttpMethod.DELETE, "/public/visits/" + companion + "/reminder-subscription", Map.of("endpoint", "https://push.example/ro-1")));
        assertForbidden(post("/public/visits/" + companion + "/companions", null));
        assertForbidden(exchange(HttpMethod.GET, "/public/visits/" + companion + "/companions", null));
        assertForbidden(exchange(HttpMethod.DELETE, "/public/visits/" + companion + "/companions/" + UUID.randomUUID(), null));
        // nothing changed for the patient
        assertThat(jdbc.queryForObject("select count(*) from feedback where visit_id = ?", Integer.class, r.visit().getId())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from patient_push_subscription where endpoint = 'https://push.example/ro-1'", Integer.class)).isZero();
        // the clinic counter does not admit anyone on a companion link
        RestClient staff = client;
        Map<?, ?> login = staff.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", "drcomp", "roles", List.of("CLINIC", "ADMIN"), "station_ids", List.of("CLN-ORT"))).retrieve().body(Map.class);
        ResponseEntity<String> arrival = staff.post().uri("/staff/stations/CLN-ORT/arrivals").header(HttpHeaders.AUTHORIZATION, "Bearer " + login.get("access_token"))
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("qr_payload", "http://localhost:4200/t/" + companion))
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(arrival.getStatusCode().value()).isEqualTo(403);
        // the patient's own token still works for the same endpoints
        assertThat(post("/public/visits/" + r.trackerToken() + "/presence", Map.of("presence", "VIRTUAL")).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void atMostTwoActiveLinksAndPushStaysWithinTheVisitMaximum() {
        VisitService.CheckInResult r = checkIn("HSI40103", "620101015903", "LIM AH CHOO");
        String patient = r.trackerToken();
        String first = companionOf(patient);
        companionOf(patient);
        ResponseEntity<String> third = exchange(HttpMethod.POST, "/public/visits/" + patient + "/companions", null);
        assertThat(third.getStatusCode().value()).isEqualTo(409);
        assertThat(third.getBody()).contains("TOO_MANY_COMPANIONS");
        // revoking one frees a slot
        String firstId = String.valueOf(((Map<?, ?>) ((List<?>) client.get().uri("/public/visits/" + patient + "/companions").retrieve().body(Map.class)
                .get("items")).get(0)).get("companion_id"));
        assertThat(delete("/public/visits/" + patient + "/companions/" + firstId)).isEqualTo(204);
        assertThat(get("/public/visits/" + first).getStatusCode().value()).isEqualTo(404);
        String third2 = companionOf(patient);

        // the per-visit push maximum (5) counts the companions' phones too
        for (int i = 1; i <= 4; i++) {
            assertThat(post("/public/visits/" + patient + "/push-subscription",
                    Map.of("endpoint", "https://push.example/lim-" + i, "keys", Map.of("p256dh", "k", "auth", "a"))).getStatusCode().value()).isEqualTo(201);
        }
        assertThat(post("/public/visits/" + third2 + "/push-subscription",
                Map.of("endpoint", "https://push.example/lim-c", "keys", Map.of("p256dh", "k", "auth", "a"))).getStatusCode().value()).isEqualTo(201);
        ResponseEntity<String> sixth = exchange(HttpMethod.POST, "/public/visits/" + third2 + "/push-subscription",
                Map.of("endpoint", "https://push.example/lim-c2", "keys", Map.of("p256dh", "k", "auth", "a")));
        assertThat(sixth.getStatusCode().value()).isEqualTo(409);
        assertThat(sixth.getBody()).contains("TOO_MANY_SUBSCRIPTIONS");
        // a companion may switch off only its own browser, not the patient's
        assertThat(exchange(HttpMethod.DELETE, "/public/visits/" + third2 + "/push-subscription", Map.of("endpoint", "https://push.example/lim-1"))
                .getStatusCode().value()).isEqualTo(204);
        assertThat(jdbc.queryForObject("select count(*) from push_subscription where endpoint = 'https://push.example/lim-1'", Integer.class)).isEqualTo(1);
        assertThat(exchange(HttpMethod.DELETE, "/public/visits/" + third2 + "/push-subscription", Map.of("endpoint", "https://push.example/lim-c"))
                .getStatusCode().value()).isEqualTo(204);
        assertThat(jdbc.queryForObject("select count(*) from push_subscription where endpoint = 'https://push.example/lim-c'", Integer.class)).isZero();
    }

    @Test
    void expiredCompanionLinkIsGone() {
        VisitService.CheckInResult r = checkIn("HSI40104", "630101015904", "SITI BINTI AWANG");
        String companion = companionOf(r.trackerToken());
        jdbc.update("update patient_token set expires_at = now() - interval '1 minute' where scope = 'COMPANION' and visit_id = ?", r.visit().getId());
        ResponseEntity<String> expired = get("/public/visits/" + companion);
        assertThat(expired.getStatusCode().value()).isEqualTo(410);
        assertThat(expired.getBody()).contains("TOKEN_EXPIRED");
        // an expired link no longer counts towards the maximum
        companionOf(r.trackerToken());
        companionOf(r.trackerToken());
        // an unknown token: 401
        assertThat(get("/public/visits/pc_nobody").getStatusCode().value()).isEqualTo(401);
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private VisitService.CheckInResult checkIn(String mrn, String ic, String name) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, ic, name, LocalDate.of(1960, 1, 1), "F", "0123456789", Set.of()), "c-" + mrn, Instant.now());
        hisData.upsertAppointment("APPT-" + mrn, mrn, "ORT-OPD", ZonedDateTime.of(LocalDate.now(KL), java.time.LocalTime.of(11, 0), KL).toInstant(),
                "SCHEDULED", "ca-" + mrn, Instant.now());
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(visits.identify(mrn, null).patientId(), Visit.Channel.COUNTER,
                Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        created.add(r.visit().getId());
        return r;
    }

    private String companionOf(String patientToken) {
        ResponseEntity<Map> created = post("/public/visits/" + patientToken + "/companions", null);
        assertThat(created.getStatusCode().value()).isEqualTo(201);
        String url = String.valueOf(created.getBody().get("share_url"));
        return url.substring(url.lastIndexOf("/t/") + 3);
    }

    private static void assertForbidden(ResponseEntity<?> response) {
        assertThat(response.getStatusCode().value()).isEqualTo(403);
        assertThat(String.valueOf(response.getBody())).contains("COMPANION_READ_ONLY");
    }

    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> post(String uri, Object body) {
        var spec = client.post().uri(uri).contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            spec.body(body);
        }
        return spec.retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(Map.class);
    }

    private ResponseEntity<String> get(String uri) {
        return client.get().uri(uri).retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
    }

    private int delete(String uri) {
        return client.delete().uri(uri).retrieve().onStatus(s -> true, (q, s) -> { }).toBodilessEntity().getStatusCode().value();
    }

    private ResponseEntity<String> exchange(HttpMethod method, String uri, Object body) {
        var spec = client.method(method).uri(uri).contentType(MediaType.APPLICATION_JSON);
        if (body != null) {
            spec.body(body);
        }
        return spec.retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
    }

    /** Opens the SSE stream, reads the status line and hangs up. */
    private int streamStatus(String token) throws Exception {
        HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        HttpRequest req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/public/visits/" + token + "/stream"))
                .header("Accept", "text/event-stream").timeout(Duration.ofSeconds(10)).GET().build();
        HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
        res.body().close();
        return res.statusCode();
    }
}
