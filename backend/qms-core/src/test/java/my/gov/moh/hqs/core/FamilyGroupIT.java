package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.queue.OrderingPolicy;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Family group (REQ-62, V17): a mother registers two children one after the other; the second check-in names the first
 * child's tracker token. Each child keeps their own visit, ticket and link. The queue keeps the two adjacent (the second
 * child takes the first child's anchor time), a room that has one child does not let another room call the sibling, and
 * the room that finished one child calls the sibling next even when a priority patient has a longer weighted wait. The
 * tracker shows the group without tokens; API-P20 mints a token per member for the registering patient's own phone and
 * refuses a companion link. At most GROUP_MAX members; a closed visit cannot be joined.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class FamilyGroupIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");
    private static final Actor COUNTER = new Actor(Actor.Type.STAFF, "svc", "clerk1", "REG-C2", List.of("COUNTER"), List.of(), "t");
    private static final Actor ROOM_1 = new Actor(Actor.Type.STAFF, "svc", "drfam1", "ORT-R1", List.of("CLINIC"), List.of("CLN-ORT"), "t");
    private static final Actor ROOM_2 = new Actor(Actor.Type.STAFF, "svc", "drfam2", "ORT-R2", List.of("CLINIC"), List.of("CLN-ORT"), "t");

    @Autowired HisDataService hisData;
    @Autowired VisitService visits;
    @Autowired QueueService queue;
    @Autowired QueueQueries queueQueries;
    @Autowired JdbcTemplate jdbc;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private RestClient client;
    private final List<UUID> created = new ArrayList<>();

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
    void childrenRegisteredTogetherStayTogetherInTheQueueAndOnTheTracker() throws Exception {
        VisitService.CheckInResult aisyah = checkIn("HSI50101", "190101015901", "AISYAH BINTI KAMAL", LocalDate.of(2019, 1, 1), null);
        VisitService.CheckInResult stranger = checkIn("HSI50102", "850101015902", "LIM WEI", LocalDate.of(1985, 1, 1), null);
        VisitService.CheckInResult adam = checkIn("HSI50103", "210101015903", "ADAM BIN KAMAL", LocalDate.of(2021, 1, 1), aisyah.visit().getId());

        // one group, created when the second child joined; the first child's visit was pulled in
        UUID group = visits.get(aisyah.visit().getId()).getGroupId();
        assertThat(group).isNotNull();
        assertThat(adam.visit().getGroupId()).isEqualTo(group);
        assertThat(jdbc.queryForObject("select count(*) from visit where group_id = ?", Integer.class, group)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select channel from visit_group where id = ?", String.class, group)).isEqualTo("COUNTER");
        // separate tickets, both in the same series
        assertThat(aisyah.visit().getTicketNo()).isNotEqualTo(adam.visit().getTicketNo());
        assertThat(aisyah.visit().getSeriesCode()).isEqualTo(adam.visit().getSeriesCode());

        // the tracker snapshot (API-P03) names the members with tickets and statuses, never with tokens
        Map<?, ?> view = client.get().uri("/public/visits/" + aisyah.trackerToken()).retrieve().body(Map.class);
        Map<?, ?> g = (Map<?, ?>) view.get("group");
        assertThat(g.get("size")).isEqualTo(2);
        assertThat(g.get("max")).isEqualTo(VisitService.GROUP_MAX);
        @SuppressWarnings("unchecked") List<Map<?, ?>> members = (List<Map<?, ?>>) g.get("members");
        assertThat(members.stream().map(m -> String.valueOf(m.get("ticket"))).toList())
                .containsExactly(aisyah.visit().getTicketNo(), adam.visit().getTicketNo());
        assertThat(members).allMatch(m -> m.get("tracker_token") == null);
        assertThat(members.get(0).get("current")).isEqualTo(true);
        assertThat(members.get(1).get("current")).isEqualTo(false);
        assertThat(members).allMatch(m -> !m.containsKey("patient") && !m.containsKey("mrn") && !m.containsKey("name"));

        // API-P20 with the patient's own token: a tracker token per member; the sibling's token opens the sibling's tracker
        Map<?, ?> withTokens = client.get().uri("/public/visits/" + adam.trackerToken() + "/group").retrieve().body(Map.class);
        @SuppressWarnings("unchecked") List<Map<?, ?>> tokenised = (List<Map<?, ?>>) withTokens.get("members");
        assertThat(tokenised).allMatch(m -> String.valueOf(m.get("tracker_token")).startsWith("pt_"));
        String aisyahAgain = String.valueOf(tokenised.get(0).get("tracker_token"));
        // refreshing the family strip returns the same tokens and stores nothing new (derived, not minted per call)
        int tokenRows = jdbc.queryForObject("select count(*) from patient_token where issued_via = 'GROUP'", Integer.class);
        Map<?, ?> again = client.get().uri("/public/visits/" + adam.trackerToken() + "/group").retrieve().body(Map.class);
        assertThat(((Map<?, ?>) ((List<?>) again.get("members")).get(0)).get("tracker_token")).isEqualTo(aisyahAgain);
        assertThat(jdbc.queryForObject("select count(*) from patient_token where issued_via = 'GROUP'", Integer.class)).isEqualTo(tokenRows);
        assertThat(client.get().uri("/public/visits/" + aisyahAgain).retrieve().body(Map.class).get("ticket")).isEqualTo(aisyah.visit().getTicketNo());

        // a companion link sees one ticket only and cannot open the group or register anyone (EC-48)
        String companion = companionOf(aisyah.trackerToken());
        assertThat(client.get().uri("/public/visits/" + companion).retrieve().body(Map.class).get("group")).isNull();
        ResponseEntity<String> forbidden = get("/public/visits/" + companion + "/group");
        assertThat(forbidden.getStatusCode().value()).isEqualTo(403);
        assertThat(forbidden.getBody()).contains("COMPANION_READ_ONLY");
        UUID strangerPatient = visits.identify("HSI50102", null).patientId();
        ResponseEntity<String> kiosk = client.post().uri("/device/kiosk/check-in").header("X-Device-Key", "dev-kiosk-1").header("Idempotency-Key", UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("identify_ref", strangerPatient.toString(), "language", "ms", "print", false, "group_token", companion))
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(kiosk.getStatusCode().value()).as(kiosk.getBody()).isEqualTo(403);

        // ordering: the stranger registered between the two children sorts after both (the group takes the anchor time)
        List<String> order = queueQueries.orderedEligible("CLN-ORT").stream().map(QueueEntry::getTicketNo).toList();
        int ia = order.indexOf(aisyah.visit().getTicketNo());
        int id = order.indexOf(adam.visit().getTicketNo());
        int is = order.indexOf(stranger.visit().getTicketNo());
        assertThat(ia).isGreaterThanOrEqualTo(0);
        assertThat(id).isEqualTo(ia + 1);
        assertThat(is).isGreaterThan(id);
        // and Adam's tracker counts "ahead" from the anchor: exactly one more than his sister
        Map<?, ?> adamView = client.get().uri("/public/visits/" + adam.trackerToken()).retrieve().body(Map.class);
        Map<?, ?> aisyahView = client.get().uri("/public/visits/" + aisyah.trackerToken()).retrieve().body(Map.class);
        assertThat(((Map<?, ?>) adamView.get("current")).get("ahead")).isEqualTo((Integer) ((Map<?, ?>) aisyahView.get("current")).get("ahead") + 1);
        // the staff row carries the family size
        assertThat(queueQueries.stationQueue("CLN-ORT", "ms").entries().stream()
                .filter(e -> e.ticket().equals(adam.visit().getTicketNo())).findFirst().orElseThrow().groupSize()).isEqualTo(2);

        // Room 1 reaches Aisyah; while she is in Room 1, Room 2 must not call Adam (EC-56)
        QueueEntry first = callUntil(ROOM_1, aisyah.visit().getTicketNo());
        Optional<QueueEntry> room2 = queue.callNext("ORT-R2", ROOM_2);
        assertThat(room2.map(QueueEntry::getTicketNo)).as("Room 2 skips the sibling").isNotEqualTo(Optional.of(adam.visit().getTicketNo()));
        // a priority patient (elderly, weight 2) arrives meanwhile and soon out-waits Adam's own joined_at and his anchor
        VisitService.CheckInResult nenek = checkIn("HSI50104", "500101015904", "ROKIAH BINTI AHMAD", LocalDate.of(1950, 1, 1), null);
        assertThat(nenek.visit().getPriorityCategory()).isEqualTo("ELDERLY");
        // she has been waiting 10 minutes: at weight 2 she out-waits Adam (weight 1) even from his sister's anchor time
        jdbc.update("update queue_entry set joined_at = now() - interval '10 minutes' where visit_id = ?", nenek.visit().getId());
        QueueEntry adamEntry = queueQueries.liveForVisit(adam.visit().getId()).get(0);
        QueueEntry nenekEntry = queueQueries.liveForVisit(nenek.visit().getId()).get(0);
        Instant now = Instant.now();
        assertThat(OrderingPolicy.effectiveWait(nenekEntry, now)).as("without the family rule the elderly patient would be next")
                .isGreaterThan(OrderingPolicy.effectiveWait(adamEntry, now, aisyah.visit().getOpenedAt()));
        // Room 1 finishes Aisyah and calls next: Adam follows his sister into the same room (EC-57)
        queue.serveComplete(first.getId(), ROOM_1);
        QueueEntry next = queue.callNext("ORT-R1", ROOM_1).orElseThrow();
        assertThat(next.getTicketNo()).isEqualTo(adam.visit().getTicketNo());
        // then the queue is back to the weighted order
        queue.serveComplete(next.getId(), ROOM_1);
        assertThat(queue.callNext("ORT-R1", ROOM_1).map(QueueEntry::getTicketNo)).contains(nenek.visit().getTicketNo());
        room2.ifPresent(e -> queue.serveComplete(e.getId(), ROOM_2));
    }

    @Test
    void atMostFourMembersAndOnlyAnOpenVisitCanBeJoined() {
        VisitService.CheckInResult first = checkIn("HSI50111", "150101015911", "ANAK SATU", LocalDate.of(2015, 1, 1), null);
        checkIn("HSI50112", "160101015912", "ANAK DUA", LocalDate.of(2016, 1, 1), first.visit().getId());
        checkIn("HSI50113", "170101015913", "ANAK TIGA", LocalDate.of(2017, 1, 1), first.visit().getId());
        checkIn("HSI50114", "180101015914", "ANAK EMPAT", LocalDate.of(2018, 1, 1), first.visit().getId());
        assertThatThrownBy(() -> checkIn("HSI50115", "190101015915", "ANAK LIMA", LocalDate.of(2019, 1, 1), first.visit().getId()))
                .isInstanceOf(ApiException.class).hasFieldOrPropertyWithValue("code", "GROUP_FULL");
        assertThat(jdbc.queryForObject("select count(*) from visit where group_id = ?", Integer.class, first.visit().getGroupId() == null
                ? visits.get(first.visit().getId()).getGroupId() : first.visit().getGroupId())).isEqualTo(4);

        // the same patient cannot be registered against their own ticket; a closed visit cannot be joined
        VisitService.CheckInResult alone = checkIn("HSI50116", "200101015916", "ANAK ENAM", LocalDate.of(2020, 1, 1), null);
        visits.abandon(alone.visit().getId(), COUNTER);
        assertThatThrownBy(() -> checkIn("HSI50117", "210101015917", "ANAK TUJUH", LocalDate.of(2021, 1, 1), alone.visit().getId()))
                .isInstanceOf(ApiException.class).hasFieldOrPropertyWithValue("code", "GROUP_CLOSED");
        // an unknown anchor token at the kiosk is 401, never a silent plain check-in
        UUID p = visits.identify("HSI50117", null).patientId();
        ResponseEntity<String> kiosk = client.post().uri("/device/kiosk/check-in").header("X-Device-Key", "dev-kiosk-1").header("Idempotency-Key", UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("identify_ref", p.toString(), "language", "ms", "print", false, "group_token", "pt_nobody"))
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(kiosk.getStatusCode().value()).as(kiosk.getBody()).isEqualTo(HttpStatus.UNAUTHORIZED.value());
        assertThat(jdbc.queryForObject("select count(*) from visit v join patient pt on pt.id = v.patient_id where pt.mrn = 'HSI50117' and v.status <> 'PLANNED'",
                Integer.class)).isZero();
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    /** Check in at the counter for the orthopaedic clinic; {@code groupOf} names the first family member's visit. */
    private VisitService.CheckInResult checkIn(String mrn, String ic, String name, LocalDate dob, UUID groupOf) {
        hisData.upsertPatient(new HisDataService.PatientData(mrn, ic, name, dob, "F", "0171234567", Set.of()), "c-" + mrn, Instant.now());
        hisData.upsertAppointment("APPT-" + mrn, mrn, "ORT-OPD", ZonedDateTime.of(LocalDate.now(KL), LocalTime.of(11, 0), KL).toInstant(),
                "SCHEDULED", "ca-" + mrn, Instant.now());
        UUID patientId = visits.identify(mrn, null).patientId();
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(patientId, Visit.Channel.COUNTER, Visit.Presence.PHYSICAL, "ms",
                true, null, null, COUNTER, null, null, Set.of(), false, null, groupOf));
        created.add(r.visit().getId());
        return r;
    }

    /** Call next at the room until the expected ticket is called; anyone else called on the way is served and completed. */
    private QueueEntry callUntil(Actor room, String ticket) {
        for (int i = 0; i < 12; i++) {
            QueueEntry e = queue.callNext(room.actingLocation(), room).orElseThrow(() -> new AssertionError("queue empty before " + ticket));
            if (e.getTicketNo().equals(ticket)) {
                return e;
            }
            queue.serveComplete(e.getId(), room);
        }
        throw new AssertionError(ticket + " never called");
    }

    private String companionOf(String patientToken) {
        Map<?, ?> created = client.post().uri("/public/visits/" + patientToken + "/companions").contentType(MediaType.APPLICATION_JSON).retrieve().body(Map.class);
        String url = String.valueOf(created.get("share_url"));
        return url.substring(url.lastIndexOf("/t/") + 3);
    }

    private ResponseEntity<String> get(String uri) {
        return client.get().uri(uri).retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
    }
}
