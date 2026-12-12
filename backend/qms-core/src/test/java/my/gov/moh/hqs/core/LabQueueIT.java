package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.integration.HisEventConsumer;
import my.gov.moh.hqs.core.lab.LabService;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lab (blood-draw) queue slice (V16): a HIS lab order (MSG-04) puts a LAB step in the journey, before the clinic for a
 * pre-clinic test or after it when ordered during the consultation; the lab calls at its counters, "sample taken"
 * (API-S28) completes the step, and the clinic waits for MSG-09 his.lab.result_ready when the order needs the result.
 * Fasting patients weigh like a priority category until FASTING_PRIORITY_UNTIL.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class LabQueueIT {

    private static final String LAB = "LAB-01";
    private static final Actor COUNTER = new Actor(Actor.Type.STAFF, "svc", "clerk7", "REG-C1", List.of("COUNTER"), List.of(), "t");
    private static final Actor LAB_TECH = new Actor(Actor.Type.STAFF, "svc", "mlt1", "LAB-C6", List.of("LAB"), List.of(LAB), "t");
    private static final Actor EYE_DOCTOR = new Actor(Actor.Type.STAFF, "svc", "dreye", "EYE-R4", List.of("CLINIC"), List.of("CLN-EYE"), "t");

    @Autowired HisDataService hisData;
    @Autowired HisEventConsumer consumer;
    @Autowired VisitService visits;
    @Autowired QueueService queue;
    @Autowired QueueQueries queries;
    @Autowired LabService lab;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private final List<UUID> created = new ArrayList<>();
    private final Map<UUID, String> trackerTokens = new HashMap<>();
    private RestClient client;

    @BeforeEach
    void client() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        // FASTING_PRIORITY_UNTIL is 10:00; the tests run at any hour, so the cut-off is moved to the end of the day
        lab.fastingPriorityUntil(LocalTime.MAX);
    }

    @AfterEach
    void cleanUp() {
        lab.fastingPriorityUntil(null);
        for (UUID v : created) {
            queue.cancelLive(v, Actor.system());
        }
        created.clear();
    }

    @Test
    void preClinicLabOrderGoesFirstAndTheClinicWaitsForTheResult() {
        // MSG-04 before check-in: a fasting pre-clinic blood test for an orthopaedic appointment
        patient("HSI20951", "900808015551", "AMINAH BINTI YUSOF", LocalDate.of(1990, 8, 8));
        hisData.upsertAppointment("APPT-LAB-1", "HSI20951", "ORT-OPD", Instant.now().plus(20, ChronoUnit.MINUTES), "SCHEDULED", "lab-appt-1", Instant.now());
        labOrder("LAB-IT-1", "HSI20951", Map.of("pre_clinic", true, "fasting", true,
                "tests", List.of(Map.of("code", "FBS", "name", "Gula darah berpuasa"), Map.of("code", "LIPID", "name", "Profil lipid"))));
        assertThat(jdbc.queryForObject("select count(*) from lab_order_test t join his_order o on o.id = t.lab_order_id where o.his_order_id = 'LAB-IT-1'",
                Integer.class)).isEqualTo(2);

        UUID visit = checkIn("HSI20951");
        Map<String, String> status = stepStatus(visit);
        assertThat(status).containsEntry(LAB, "ACTIVE").containsEntry("CLN-ORT", "PLANNED");
        assertThat(placement("LAB-IT-1")).isEqualTo("BEFORE_CLINIC");
        assertThat(seq(visit, LAB)).isLessThan(seq(visit, "CLN-ORT"));
        QueueEntry atLab = liveAt(visit, LAB);
        assertThat(atLab.getWeight()).as("fasting before the cut-off weighs like a priority category").isEqualByComparingTo("2.0");

        // the lab calls at its counter like any station
        backdateJoin(visit, LAB, 600);
        QueueEntry called = queue.callNext("LAB-C6", LAB_TECH).orElseThrow();
        assertThat(called.getVisitId()).isEqualTo(visit);
        Map<?, ?> tracker = tracker(visit);
        assertThat(lab(tracker)).containsEntry("stage", "CALLED").containsEntry("service_point", "Counter 6");

        // the board shows the patient with the test names under "Dipanggil"
        String labJwt = jwt("mlt1", List.of("LAB"), List.of(LAB));
        Map<?, ?> board = board(labJwt);
        Map<?, ?> row = find((List<?>) board.get("called"), called.getTicketNo());
        assertThat(((Map<?, ?>) row.get("lab")).get("tests")).isEqualTo(List.of("Gula darah berpuasa", "Profil lipid"));
        assertThat(((Map<?, ?>) row.get("lab")).get("fasting")).isEqualTo(true);

        // "Sampel diambil": the lab step is DONE, but the clinic waits for the result
        Map<?, ?> res = client.post().uri("/staff/lab/entries/" + called.getId() + "/collected").header(HttpHeaders.AUTHORIZATION, "Bearer " + labJwt)
                .retrieve().body(Map.class);
        assertThat(((Map<?, ?>) res.get("entry")).get("status")).isEqualTo("DONE");
        assertThat(res.get("next_step")).isNull();
        assertThat(stepStatus(visit)).containsEntry(LAB, "DONE").containsEntry("CLN-ORT", "PLANNED");
        assertThat(queries.liveForVisit(visit)).isEmpty();
        assertThat(jdbc.queryForObject("select l.collected_by from lab_order l join his_order o on o.id = l.id where o.his_order_id = 'LAB-IT-1'", String.class))
                .isEqualTo("mlt1");
        assertThat(jdbc.queryForObject("select count(*) from outbox_event where event_type = 'lab.stage_changed' and payload::text like ?", Integer.class,
                "%" + called.getTicketNo() + "%")).isPositive();
        assertThat(lab(tracker(visit))).containsEntry("stage", "COLLECTED").containsEntry("awaiting_result", true);
        assertThat(find((List<?>) board(labJwt).get("collected"), called.getTicketNo())).isNotNull();

        // MSG-09: the result is ready, the clinic step starts with the same number
        consumer.on(envelope("his.lab.result_ready", Map.of("his_order_id", "LAB-IT-1", "result_ready_at", OffsetDateTime.now().toString())));
        assertThat(stepStatus(visit)).containsEntry("CLN-ORT", "ACTIVE");
        QueueEntry atClinic = liveAt(visit, "CLN-ORT");
        assertThat(atClinic.getTicketNo()).isEqualTo(called.getTicketNo());
        Map<String, Object> after = lab(tracker(visit));
        assertThat(after).containsEntry("stage", "RESULT_READY").containsEntry("awaiting_result", false);
        assertThat(((Map<?, ?>) after.get("next_station")).get("id")).isEqualTo("CLN-ORT");
        assertThat(find((List<?>) board(labJwt).get("result_ready"), called.getTicketNo())).isNotNull();
        // a repeated MSG-09 changes nothing
        consumer.on(envelope("his.lab.result_ready", Map.of("his_order_id", "LAB-IT-1")));
        assertThat(stepStatus(visit)).containsEntry("CLN-ORT", "ACTIVE");
    }

    @Test
    void labOrderedDuringTheConsultationGoesAfterTheClinic() {
        patient("HSI20952", "910909015552", "BALQIS BINTI HARUN", LocalDate.of(1991, 9, 9));
        hisData.upsertAppointment("APPT-LAB-2", "HSI20952", "EYE-OPD", Instant.now().plus(5, ChronoUnit.MINUTES), "SCHEDULED", "lab-appt-2", Instant.now());
        UUID visit = checkIn("HSI20952");
        assertThat(stepStatus(visit)).containsEntry("CLN-EYE", "ACTIVE");

        // the doctor orders blood tests while the patient is at the eye clinic: no pre-clinic flag
        labOrder("LAB-IT-2", "HSI20952", Map.of("tests", List.of("FBC")));
        assertThat(placement("LAB-IT-2")).isEqualTo("AFTER_CLINIC");
        assertThat(stepStatus(visit)).containsEntry("CLN-EYE", "ACTIVE").containsEntry(LAB, "PLANNED");
        assertThat(seq(visit, "CLN-EYE")).isLessThan(seq(visit, LAB));
        assertThat(liveAt(visit, "CLN-EYE")).isNotNull();

        // consultation done: the lab step starts; nothing waits for its result
        backdateJoin(visit, "CLN-EYE", 600);
        QueueEntry c = queue.callNext("EYE-R4", EYE_DOCTOR).orElseThrow();
        assertThat(c.getVisitId()).isEqualTo(visit);
        queue.serveStart(c.getId(), EYE_DOCTOR);
        queue.serveComplete(c.getId(), EYE_DOCTOR);
        assertThat(stepStatus(visit)).containsEntry(LAB, "ACTIVE");
        QueueEntry atLab = liveAt(visit, LAB);
        assertThat(atLab.getWeight()).as("not fasting: standard weight").isEqualByComparingTo(BigDecimal.ONE);
        assertThat(lab(tracker(visit))).containsEntry("stage", "WAITING");

        backdateJoin(visit, LAB, 700);
        QueueEntry called = queue.callNext("LAB-C6", LAB_TECH).orElseThrow();
        assertThat(called.getVisitId()).isEqualTo(visit);
        lab.collected(called.getId(), LAB_TECH);
        assertThat(stepStatus(visit)).containsEntry(LAB, "DONE");
        assertThat(lab(tracker(visit))).containsEntry("stage", "COLLECTED").containsEntry("awaiting_result", false);
        Map<?, ?> visitView = tracker(visit);
        assertThat(visitView.get("status")).as("nothing left: the visit is complete").isEqualTo("COMPLETED");
    }

    @Test
    void fastingPatientsGoFirstOnlyBeforeTheCutOff() {
        patient("HSI20953", "920101015553", "CHONG WEI MING", LocalDate.of(1992, 1, 1));
        patient("HSI20954", "930202015554", "DEVI A/P RAJU", LocalDate.of(1993, 2, 2));
        hisData.upsertAppointment("APPT-LAB-3", "HSI20953", "MED-OPD", Instant.now().plus(30, ChronoUnit.MINUTES), "SCHEDULED", "lab-appt-3", Instant.now());
        hisData.upsertAppointment("APPT-LAB-4", "HSI20954", "MED-OPD", Instant.now().plus(30, ChronoUnit.MINUTES), "SCHEDULED", "lab-appt-4", Instant.now());
        labOrder("LAB-IT-3", "HSI20953", Map.of("pre_clinic", true, "fasting", false, "tests", List.of("FBC")));
        labOrder("LAB-IT-4", "HSI20954", Map.of("pre_clinic", true, "fasting", true, "tests", List.of("FBS")));
        UUID notFasting = checkIn("HSI20953");
        UUID fasting = checkIn("HSI20954");
        assertThat(liveAt(fasting, LAB).getWeight()).isEqualByComparingTo("2.0");
        assertThat(liveAt(notFasting, LAB).getWeight()).isEqualByComparingTo(BigDecimal.ONE);

        // Chong waited 10 min, Devi (fasting) 6 min: 2 x 6 = 12 > 10, Devi first
        backdateJoin(notFasting, LAB, 10);
        backdateJoin(fasting, LAB, 6);
        assertThat(order(notFasting, fasting)).containsExactly(fasting, notFasting);

        // after FASTING_PRIORITY_UNTIL the fasting weight ends: 10 > 6, Chong first
        lab.fastingPriorityUntil(LocalTime.MIDNIGHT);
        assertThat(lab.applyFastingWeights(LAB)).isPositive();
        assertThat(liveAt(fasting, LAB).getWeight()).isEqualByComparingTo(BigDecimal.ONE);
        assertThat(order(notFasting, fasting)).containsExactly(notFasting, fasting);
        assertThat(lab.applyFastingWeights(LAB)).as("idempotent").isZero();
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private void patient(String mrn, String ic, String name, LocalDate born) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, ic, name, born, "F", "0120000000", Set.of()), "lab-" + mrn, Instant.now());
    }

    private void labOrder(String orderId, String mrn, Map<String, Object> extra) {
        Map<String, Object> p = new HashMap<>(extra);
        p.put("his_order_id", orderId);
        p.put("mrn", mrn);
        p.put("station_his_code", "LAB-OPD");
        p.put("ordered_at", OffsetDateTime.now().toString());
        consumer.on(envelope("his.lab.ordered", p));
    }

    private static Map<String, Object> envelope(String type, Map<String, Object> payload) {
        Map<String, Object> e = new HashMap<>();
        e.put("id", UUID.randomUUID().toString());
        e.put("type", type);
        e.put("occurred_at", OffsetDateTime.now().toString());
        e.put("payload", payload);
        return e;
    }

    private UUID checkIn(String mrn) {
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(visits.identify(mrn, null).patientId(), Visit.Channel.COUNTER,
                Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        created.add(r.visit().getId());
        trackerTokens.put(r.visit().getId(), r.trackerToken());
        return r.visit().getId();
    }

    private Map<String, String> stepStatus(UUID visit) {
        Map<String, String> m = new HashMap<>();
        jdbc.query("select station_id, status from journey_step where visit_id = ?::uuid", rs -> {
            m.put(rs.getString(1), rs.getString(2));
        }, visit.toString());
        return m;
    }

    private int seq(UUID visit, String station) {
        return jdbc.queryForObject("select seq from journey_step where visit_id = ?::uuid and station_id = ?", Integer.class, visit.toString(), station);
    }

    private String placement(String hisOrderId) {
        return jdbc.queryForObject("select l.placement from lab_order l join his_order o on o.id = l.id where o.his_order_id = ?", String.class, hisOrderId);
    }

    private QueueEntry liveAt(UUID visit, String station) {
        return queries.liveForVisit(visit).stream().filter(e -> e.getStationId().equals(station)).findFirst().orElseThrow();
    }

    private void backdateJoin(UUID visit, String station, int minutes) {
        jdbc.update("update queue_entry set joined_at = ? where visit_id = ?::uuid and station_id = ? and status = 'WAITING'",
                OffsetDateTime.ofInstant(Instant.now().minus(minutes, ChronoUnit.MINUTES), ZoneOffset.UTC), visit.toString(), station);
    }

    private List<UUID> order(UUID a, UUID b) {
        return queries.orderedEligible(LAB).stream().map(QueueEntry::getVisitId).filter(v -> v.equals(a) || v.equals(b)).toList();
    }

    private Map<?, ?> tracker(UUID visit) {
        return client.get().uri("/public/visits/" + trackerTokens.get(visit)).retrieve().body(Map.class);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> lab(Map<?, ?> tracker) {
        return (Map<String, Object>) tracker.get("lab");
    }

    private Map<?, ?> board(String jwt) {
        return client.get().uri("/staff/lab/stations/" + LAB + "/board").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).retrieve().body(Map.class);
    }

    /** A board row by ticket: a lab entry ({entry, lab}) or a card ({ticket, lab}). */
    private static Map<?, ?> find(List<?> rows, String ticket) {
        return rows.stream().map(r -> (Map<?, ?>) r).filter(r -> ticket.equals(r.get("ticket"))
                || (r.get("entry") instanceof Map<?, ?> e && ticket.equals(e.get("ticket")))).findFirst().orElse(null);
    }

    private String jwt(String user, List<String> roles, List<String> stations) {
        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(Map.of("username", user, "roles", roles, "station_ids", stations)).retrieve().body(Map.class);
        return String.valueOf(token.get("access_token"));
    }
}
