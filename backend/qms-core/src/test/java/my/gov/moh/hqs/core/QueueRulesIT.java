package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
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
 * Queue rules per station ("Peraturan giliran", docs/spec/02 §6, V10): the automatic no-show rule (re-queue once, then
 * release as NO_SHOW, by the system sweep) and the late-arrival rule (standard weight, joining time not before check-in
 * or the required counter scan). Runs at the O&G clinic, which the walking-skeleton test does not use, and switches the
 * rules off again afterwards. The sweep is called directly with the last call moved back past CALL_TIMEOUT_MIN; the
 * scheduler is slowed down in the test profile ({@code hqs.queue.auto-no-show-sweep-sec}).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class QueueRulesIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final String STATION = "CLN-OG";
    private static final Actor COUNTER = new Actor(Actor.Type.STAFF, "svc", "clerk9", "REG-C2", List.of("COUNTER"), List.of("REG-01", "CLN-OG"), "t");
    private static final Actor DOCTOR = new Actor(Actor.Type.STAFF, "svc", "drog", "OG-R1", List.of("CLINIC"), List.of(STATION), "t");

    @Autowired HisDataService hisData;
    @Autowired VisitService visits;
    @Autowired QueueService queue;
    @Autowired QueueQueries queries;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private final List<UUID> created = new ArrayList<>();
    private final Map<UUID, String> trackerTokens = new HashMap<>();
    private RestClient client;
    private String admin;

    @BeforeEach
    void client() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        admin = jwt("admin9", List.of("ADMIN"), List.of());
    }

    @AfterEach
    void cleanUp() {
        // rules off, and nothing of ours left live at the O&G clinic for other tests
        put("/admin/stations/" + STATION, Map.of("auto_no_show_enabled", false, "auto_no_show_after_calls", 0, "auto_requeue_once", true,
                "late_arrival_min", 0, "arrival_required", false));
        for (UUID v : created) {
            queue.cancelLive(v, Actor.system());
        }
        created.clear();
    }

    @Test
    void autoNoShowRequeuesOnceThenReleases() {
        Map<?, ?> station = put("/admin/stations/" + STATION, Map.of("auto_no_show_enabled", true, "auto_no_show_after_calls", 1, "auto_requeue_once", true));
        assertThat(station.get("auto_no_show_enabled")).isEqualTo(true);
        assertThat(station.get("auto_no_show_after_calls")).isEqualTo(1);
        assertThat(station.get("auto_requeue_once")).isEqualTo(true);
        assertThat(station.get("max_calls")).isEqualTo(3);
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'config.station.update' and target_id = ?", Integer.class, STATION)).isPositive();

        Instant soon = Instant.now().plus(10, ChronoUnit.MINUTES);
        UUID farah = checkIn("HSI20901", "900101015501", "FARAH BINTI OMAR", LocalDate.of(1990, 1, 1), "APPT-QR-1", soon);
        UUID gina = checkIn("HSI20902", "910202015502", "GINA A/P DAS", LocalDate.of(1991, 2, 2), "APPT-QR-2", soon);
        // Farah joined first, so she is called first
        backdateJoin(farah, 12);
        backdateJoin(gina, 6);
        QueueEntry called = queue.callNext("OG-R1", DOCTOR).orElseThrow();
        assertThat(called.getVisitId()).isEqualTo(farah);
        String ticket = called.getTicketNo();

        // within CALL_TIMEOUT_MIN nothing happens
        queue.autoNoShowSweep();
        assertThat(entry(farah).getStatus()).isEqualTo(QueueEntry.Status.CALLED);

        // first strike: back to the end of the waiting list with the same number; the room is free again
        backdateLastCall(farah, 10);
        assertThat(queue.autoNoShowSweep()).isGreaterThanOrEqualTo(1);
        QueueEntry requeued = entry(farah);
        assertThat(requeued.getStatus()).isEqualTo(QueueEntry.Status.WAITING);
        assertThat(requeued.getTicketNo()).isEqualTo(ticket);
        assertThat(requeued.getRequeueCount()).isEqualTo(1);
        assertThat(requeued.getCallCount()).isZero();
        assertThat(requeued.getServicePointId()).isNull();
        List<UUID> order = queries.orderedEligible(STATION).stream().map(QueueEntry::getVisitId).filter(v -> v.equals(farah) || v.equals(gina)).toList();
        assertThat(order).as("Farah now waits behind Gina").containsExactly(gina, farah);
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'queue.auto_requeue' and actor_type = 'SYSTEM' and target_id = ?",
                Integer.class, requeued.getId().toString())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from outbox_event where event_type = 'entry.skipped' and aggregate_id = ? and service_point_id = 'OG-R1'",
                Integer.class, requeued.getId().toString())).isEqualTo(1);
        Map<?, ?> row = row(jwt("drog", List.of("CLINIC"), List.of(STATION)), ticket);
        assertThat(row.get("requeue_count")).isEqualTo(1);
        assertThat(row.get("status")).isEqualTo("WAITING");

        // Gina is served; Farah is called again and again does not come: released as NO_SHOW, still recallable by staff
        QueueEntry second = queue.callNext("OG-R1", DOCTOR).orElseThrow();
        assertThat(second.getVisitId()).isEqualTo(gina);
        queue.serveComplete(second.getId(), DOCTOR);
        QueueEntry again = queue.callNext("OG-R1", DOCTOR).orElseThrow();
        assertThat(again.getVisitId()).isEqualTo(farah);
        backdateLastCall(farah, 10);
        queue.autoNoShowSweep();
        QueueEntry released = entry(farah);
        assertThat(released.getStatus()).isEqualTo(QueueEntry.Status.NO_SHOW);
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'queue.no_show' and actor_type = 'SYSTEM' and target_id = ?",
                Integer.class, released.getId().toString())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from outbox_event where event_type = 'entry.no_show' and aggregate_id = ?",
                Integer.class, released.getId().toString())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from call_event where entry_id = ?::uuid and type = 'NO_SHOW' and note = 'AUTO'",
                Integer.class, released.getId().toString())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select current_entry_id from service_point where id = 'OG-R1'", UUID.class)).as("the room is free again").isNull();

        // a NO_SHOW is no longer touched by the sweep; staff reinstate works as before
        queue.autoNoShowSweep();
        assertThat(entry(farah).getStatus()).isEqualTo(QueueEntry.Status.NO_SHOW);
        assertThat(queue.recall(released.getId(), DOCTOR).getStatus()).isEqualTo(QueueEntry.Status.CALLED);
        queue.serveComplete(released.getId(), DOCTOR);

        // switched off: a called patient stays CALLED however long ago the call was
        put("/admin/stations/" + STATION, Map.of("auto_no_show_enabled", false));
        UUID hani = checkIn("HSI20903", "920303015503", "HANI BINTI SALLEH", LocalDate.of(1992, 3, 3), "APPT-QR-3", soon);
        backdateJoin(hani, 60); // ahead of anyone else left at the clinic
        QueueEntry h = queue.callNext("OG-R1", DOCTOR).orElseThrow();
        assertThat(h.getVisitId()).isEqualTo(hani);
        backdateLastCall(hani, 30);
        queue.autoNoShowSweep();
        assertThat(entry(hani).getStatus()).isEqualTo(QueueEntry.Status.CALLED);
        queue.serveComplete(h.getId(), DOCTOR);
    }

    @Test
    void lateArrivalLosesPriorityWeighting() {
        LocalTime local = LocalTime.now(KL);
        Assumptions.assumeTrue(local.isAfter(LocalTime.of(1, 0)), "appointments 40 minutes ago must still be today");
        Map<?, ?> station = put("/admin/stations/" + STATION, Map.of("late_arrival_min", 15));
        assertThat(station.get("late_arrival_min")).isEqualTo(15);

        // Siti (standard, on time) and Mak Jah (elderly, weight 2, appointment 40 min ago: late)
        Instant soon = Instant.now().plus(10, ChronoUnit.MINUTES);
        UUID siti = checkIn("HSI20911", "900404015511", "SITI BINTI ZAKI", LocalDate.of(1990, 4, 4), "APPT-QR-11", soon);
        Instant beforeCheckIn = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        UUID makJah = checkIn("HSI20912", "500505015512", "ZAHARAH BINTI JAAFAR", LocalDate.of(1950, 5, 5), "APPT-QR-12", Instant.now().minus(40, ChronoUnit.MINUTES));
        // and Pak Ali (elderly, on time) keeps the priority weight
        UUID pakAli = checkIn("HSI20913", "510606015513", "ALI BIN AHMAD", LocalDate.of(1951, 6, 6), "APPT-QR-13", soon);

        QueueEntry late = entry(makJah);
        assertThat(late.getCategory()).isEqualTo("ELDERLY");
        assertThat(late.isLate()).isTrue();
        assertThat(late.getLateMin()).isBetween(39, 41);
        assertThat(late.getWeight()).isEqualByComparingTo(BigDecimal.ONE);
        assertThat(late.getJoinedAt()).as("joins at check-in, not at the appointment").isAfterOrEqualTo(beforeCheckIn.minusMillis(1));
        assertThat(entry(pakAli).isLate()).isFalse();
        assertThat(entry(pakAli).getWeight()).isEqualByComparingTo("2.0");
        assertThat(jdbc.queryForObject("select count(*) from audit_log where action = 'queue.late_arrival' and actor_type = 'SYSTEM' and target_id = ?",
                Integer.class, late.getId().toString())).isEqualTo(1);

        // Siti waited 10 min, Mak Jah 8 min: as ELDERLY (2 x 8 = 16) she would go first; late, she goes after Siti (8 < 10)
        backdateJoin(siti, 10);
        backdateJoin(makJah, 8);
        backdateJoin(pakAli, 6); // on-time elderly: 2 x 6 = 12 > 10, ahead of Siti
        List<UUID> order = queries.orderedEligible(STATION).stream().map(QueueEntry::getVisitId)
                .filter(v -> v.equals(siti) || v.equals(makJah) || v.equals(pakAli)).toList();
        assertThat(order).containsExactly(pakAli, siti, makJah);

        // the staff grid and the tracker show the "Lewat" flag
        Map<?, ?> row = row(jwt("drog", List.of("CLINIC"), List.of(STATION)), late.getTicketNo());
        assertThat(row.get("late")).isEqualTo(true);
        assertThat(row.get("late_min")).isNotNull();
        assertThat(row(jwt("drog", List.of("CLINIC"), List.of(STATION)), entry(siti).getTicketNo()).get("late")).isEqualTo(false);
        Map<?, ?> tracker = client.get().uri("/public/visits/" + trackerTokens.get(makJah)).retrieve().body(Map.class);
        assertThat(((Map<?, ?>) tracker.get("current")).get("late")).isEqualTo(true);

        // EC-23: changing the category of a late patient keeps the standard weight
        queue.changeCategory(makJah, "OKU", "CARD_SHOWN", COUNTER);
        assertThat(entry(makJah).getWeight()).isEqualByComparingTo(BigDecimal.ONE);

        // where arrival is required, lateness is judged at the counter scan; the joining time becomes the scan time
        put("/admin/stations/" + STATION, Map.of("arrival_required", true));
        try {
            UUID nora = checkIn("HSI20914", "520707015514", "NORA BINTI HASHIM", LocalDate.of(1952, 7, 7), "APPT-QR-14", soon);
            assertThat(entry(nora).isLate()).as("on time at check-in").isFalse();
            backdateJoin(nora, 90);
            jdbc.update("update appointment set scheduled_at = ? where his_appt_id = 'APPT-QR-14'",
                    OffsetDateTime.ofInstant(Instant.now().minus(30, ChronoUnit.MINUTES), ZoneOffset.UTC));
            Instant scan = Instant.now().truncatedTo(ChronoUnit.MILLIS);
            client.post().uri("/staff/stations/" + STATION + "/arrivals").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt("drog", List.of("CLINIC"), List.of(STATION)))
                    .contentType(MediaType.APPLICATION_JSON).body(Map.of("qr_payload", entry(nora).getTicketNo())).retrieve().body(Map.class);
            QueueEntry n = entry(nora);
            assertThat(n.isLate()).isTrue();
            assertThat(n.getWeight()).isEqualByComparingTo(BigDecimal.ONE);
            assertThat(n.getJoinedAt()).as("checked in 90 min ago, but joins at the scan").isAfterOrEqualTo(scan.minusMillis(1));
        } finally {
            put("/admin/stations/" + STATION, Map.of("arrival_required", false, "late_arrival_min", 0));
        }
        assertThat(put("/admin/stations/" + STATION, Map.of()).get("late_arrival_min")).as("0 switches the rule off").isNull();
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private UUID checkIn(String mrn, String ic, String name, LocalDate born, String apptId, Instant at) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, ic, name, born, "F", "0120000000", Set.of()), "qr-" + mrn, Instant.now());
        hisData.upsertAppointment(apptId, mrn, "OG-OPD", at, "SCHEDULED", "qr-" + apptId, Instant.now());
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(visits.identify(mrn, null).patientId(), Visit.Channel.COUNTER,
                Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        created.add(r.visit().getId());
        trackerTokens.put(r.visit().getId(), r.trackerToken());
        assertThat(queries.liveForVisit(r.visit().getId())).extracting(QueueEntry::getStationId).containsExactly(STATION);
        return r.visit().getId();
    }

    private QueueEntry entry(UUID visitId) {
        UUID id = jdbc.queryForObject("select id from queue_entry where visit_id = ?::uuid and station_id = ? order by created_at desc limit 1",
                UUID.class, visitId.toString(), STATION);
        return queries.entry(id).orElseThrow();
    }

    private void backdateJoin(UUID visitId, int minutes) {
        jdbc.update("update queue_entry set joined_at = ? where visit_id = ?::uuid and station_id = ?",
                OffsetDateTime.ofInstant(Instant.now().minus(minutes, ChronoUnit.MINUTES), ZoneOffset.UTC), visitId.toString(), STATION);
    }

    private void backdateLastCall(UUID visitId, int minutes) {
        jdbc.update("update queue_entry set last_called_at = ? where visit_id = ?::uuid and station_id = ?",
                OffsetDateTime.ofInstant(Instant.now().minus(minutes, ChronoUnit.MINUTES), ZoneOffset.UTC), visitId.toString(), STATION);
    }

    private Map<?, ?> row(String jwt, String ticket) {
        Map<?, ?> q = client.get().uri("/staff/stations/" + STATION + "/queue").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).retrieve().body(Map.class);
        return ((List<?>) q.get("entries")).stream().map(r -> (Map<?, ?>) r).filter(r -> ticket.equals(r.get("ticket"))).findFirst().orElseThrow();
    }

    private Map<?, ?> put(String uri, Map<String, Object> body) {
        return client.put().uri(uri).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).contentType(MediaType.APPLICATION_JSON)
                .body(new HashMap<>(body)).retrieve().body(Map.class);
    }

    private String jwt(String user, List<String> roles, List<String> stations) {
        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", user, "roles", roles, "station_ids", stations)).retrieve().body(Map.class);
        return String.valueOf(token.get("access_token"));
    }
}
