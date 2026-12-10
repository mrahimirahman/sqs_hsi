package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.payment.FakeHisApiClient;
import my.gov.moh.hqs.core.payment.FakeIpaymentGateway;
import my.gov.moh.hqs.core.payment.PaymentService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.HisOrder;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitService;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The walking-skeleton slice end to end (plan/01 §1, §6): HIS events → check-in → weighted call → done → prescription
 * → pharmacy stages → call → done → visit completed → KPI summary. Covers T-03, T-04, T-05, T-07, T-08, T-12, T-14.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class WalkingSkeletonIT {

    private static final ZoneId KL = ZoneId.of("Asia/Kuala_Lumpur");

    @Autowired HisDataService hisData;
    @Autowired VisitService visits;
    @Autowired QueueService queue;
    @Autowired QueueQueries queries;
    @Autowired JdbcTemplate jdbc;
    @Autowired FakeHisApiClient fakeHis;
    @Autowired FakeIpaymentGateway fakeIpayment;
    @Autowired PaymentService paymentService;
    @org.springframework.boot.test.web.server.LocalServerPort int port;

    private static final Actor COUNTER = new Actor(Actor.Type.STAFF, "svc", "clerk1", "REG-C2", List.of("COUNTER"), List.of(), "t");
    private static final Actor DOCTOR = new Actor(Actor.Type.STAFF, "svc", "drsiti", "ORT-R3", List.of("CLINIC"), List.of("CLN-ORT"), "t");
    private static final Actor PHARMACIST = new Actor(Actor.Type.STAFF, "svc", "ph1", "PHM-C2", List.of("PHARMACY"), List.of("PHM-OP"), "t");

    private static UUID nurAinaVisit;
    private static UUID ahmadVisit;

    private Instant today(int hour, int minute) {
        return ZonedDateTime.of(LocalDate.now(KL), java.time.LocalTime.of(hour, minute), KL).toInstant();
    }

    @Test
    @Order(1)
    void hisEventsCreatePatientsAppointmentsAndPlannedVisits() {
        hisData.upsertPatient(new HisDataService.PatientData("HSI10255", "920101015566", "NUR AINA BINTI KAMAL", LocalDate.of(1992, 1, 1), "F", "0123456789", Set.of()), "m1", Instant.now());
        hisData.upsertPatient(new HisDataService.PatientData("HSI10241", "580505015577", "AHMAD SABRI BIN YUSOF", LocalDate.of(1958, 5, 5), "M", "0198765432", Set.of()), "m2", Instant.now());
        hisData.upsertAppointment("APPT-1", "HSI10255", "ORT-OPD", today(10, 0), "SCHEDULED", "m3", Instant.now());
        hisData.upsertAppointment("APPT-2", "HSI10241", "ORT-OPD", today(10, 0), "SCHEDULED", "m4", Instant.now());
        // duplicate control id changes nothing (T-03)
        hisData.upsertAppointment("APPT-1", "HSI10255", "ORT-OPD", today(10, 0), "SCHEDULED", "m3", Instant.now());

        VisitService.Identified id = visits.identify("HSI10255", null);
        assertThat(id.appointmentsToday()).hasSize(1);
        assertThat(id.patient().maskedName()).matches("N[*]+ A[*]+ B[*]+ K[*]+"); // spec/08: first letter of each word
    }

    @Test
    @Order(2)
    void checkInIssuesOneTicketAndRefusesASecondVisit() {
        VisitService.Identified nur = visits.identify("HSI10255", null);
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(nur.patientId(), Visit.Channel.COUNTER, Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        nurAinaVisit = r.visit().getId();
        assertThat(r.visit().getTicketNo()).matches("A\\d{4}");
        assertThat(r.steps()).extracting(JourneyStep::getStationId).containsExactly("CLN-ORT");
        assertThat(r.steps().get(0).getStatus()).isEqualTo(JourneyStep.Status.ACTIVE);
        assertThat(r.trackerToken()).startsWith("pt_");

        assertThatThrownBy(() -> visits.checkIn(new VisitService.CheckInCommand(nur.patientId(), Visit.Channel.KIOSK, Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER)))
                .isInstanceOf(ApiException.class).extracting("code").isEqualTo("ALREADY_CHECKED_IN");

        VisitService.Identified ahmad = visits.identify("HSI10241", null);
        VisitService.CheckInResult r2 = visits.checkIn(new VisitService.CheckInCommand(ahmad.patientId(), Visit.Channel.COUNTER, Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        ahmadVisit = r2.visit().getId();
        assertThat(r2.visit().getPriorityCategory()).isEqualTo("ELDERLY");
        assertThat(r2.visit().getTicketNo()).as("68-year-old citizen → series C, HSI Pangkal 3 (REQ-38)").matches("C\\d{4}");
    }

    @Test
    @Order(3)
    void weightedOrderingCallsThePriorityPatientFirstAndDoneAdvancesTheJourney() {
        // T-07 acceptance: A joined 09:20, P joined 09:29, call-next at 09:41 returns P (1.0 x 21 min < 2.0 x 12 min).
        Instant now = Instant.now();
        jdbc.update("update queue_entry set joined_at = ? where visit_id = ?", OffsetDateTime.ofInstant(now.minus(21, ChronoUnit.MINUTES), ZoneOffset.UTC), nurAinaVisit);
        jdbc.update("update queue_entry set joined_at = ? where visit_id = ?", OffsetDateTime.ofInstant(now.minus(12, ChronoUnit.MINUTES), ZoneOffset.UTC), ahmadVisit);
        Optional<QueueEntry> first = queue.callNext("ORT-R3", DOCTOR);
        assertThat(first).isPresent();
        assertThat(first.get().getTicketNo()).startsWith("C");
        assertThat(first.get().getStatus()).isEqualTo(QueueEntry.Status.CALLED);

        assertThatThrownBy(() -> queue.callNext("ORT-R3", DOCTOR)).isInstanceOf(ApiException.class).extracting("code").isEqualTo("SERVICE_POINT_BUSY");

        queue.serveComplete(first.get().getId(), DOCTOR);
        Optional<QueueEntry> second = queue.callNext("ORT-R3", DOCTOR);
        assertThat(second).isPresent();
        assertThat(second.get().getTicketNo()).startsWith("A");

        // recall limit (T-07): two recalls then the third attempt becomes no-show
        queue.recall(second.get().getId(), DOCTOR);
        queue.recall(second.get().getId(), DOCTOR);
        assertThatThrownBy(() -> queue.recall(second.get().getId(), DOCTOR)).isInstanceOf(ApiException.class).extracting("code").isEqualTo("MAX_CALLS_REACHED");
        QueueEntry noShow = queries.entry(second.get().getId()).orElseThrow();
        assertThat(noShow.getStatus()).isEqualTo(QueueEntry.Status.NO_SHOW);

        // staff reinstate and finish
        queue.recall(second.get().getId(), DOCTOR);
        queue.serveComplete(second.get().getId(), DOCTOR);
        assertThat(visits.get(nurAinaVisit).getStatus()).isEqualTo(Visit.Status.COMPLETED);
    }

    @Test
    @Order(4)
    void prescriptionCreatesPharmacyEntryThatBecomesEligibleWhenReady() {
        // Ahmad's visit is completed in step 3 too; a new prescription for a completed visit is ignored.
        // Create a third patient with a clinic step still open, then send the RDE while the clinic is active.
        hisData.upsertPatient(new HisDataService.PatientData("HSI10266", "880303015588", "KHAIRUL ANUAR BIN HASSAN", LocalDate.of(1988, 3, 3), "M", null, Set.of()), "m5", Instant.now());
        hisData.upsertAppointment("APPT-3", "HSI10266", "ORT-OPD", today(10, 30), "SCHEDULED", "m6", Instant.now());
        VisitService.Identified k = visits.identify("HSI10266", null);
        VisitService.CheckInResult r = visits.checkIn(new VisitService.CheckInCommand(k.patientId(), Visit.Channel.COUNTER, Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        UUID visitId = r.visit().getId();
        String ticket = r.visit().getTicketNo();

        hisData.upsertOrder("RX-1", "HSI10266", HisOrder.Kind.PRESCRIPTION, "PHM-OPD", 3, Instant.now(), "m7", Instant.now());
        List<QueueEntry> live = queries.liveForVisit(visitId);
        assertThat(live).extracting(QueueEntry::getStationId).containsExactlyInAnyOrder("CLN-ORT", "PHM-OP");
        QueueEntry pharmacy = live.stream().filter(e -> e.getStationId().equals("PHM-OP")).findFirst().orElseThrow();
        assertThat(pharmacy.getTicketNo()).isEqualTo(ticket);
        assertThat(pharmacy.getPharmacyStage()).isEqualTo(QueueEntry.PharmacyStage.SCREENING);
        assertThat(queries.orderedEligible("PHM-OP")).isEmpty();

        // clinic done → pharmacy step active, still ineligible until READY (REQ-16)
        QueueEntry clinic = queue.callNext("ORT-R3", DOCTOR).orElseThrow();
        queue.serveComplete(clinic.getId(), DOCTOR);
        assertThat(queries.orderedEligible("PHM-OP")).isEmpty();

        queue.setPharmacyStage(pharmacy.getId(), QueueEntry.PharmacyStage.PREPARATION, PHARMACIST);
        queue.setPharmacyStage(pharmacy.getId(), QueueEntry.PharmacyStage.READY, PHARMACIST);
        assertThat(queries.orderedEligible("PHM-OP")).extracting(QueueEntry::getTicketNo).containsExactly(ticket);

        QueueEntry called = queue.callNext("PHM-C2", PHARMACIST).orElseThrow();
        assertThat(called.getTicketNo()).isEqualTo(ticket);
        queue.serveStart(called.getId(), PHARMACIST);
        queue.serveComplete(called.getId(), PHARMACIST);
        assertThat(visits.get(visitId).getStatus()).isEqualTo(Visit.Status.COMPLETED);
    }

    @Test
    @Order(5)
    void httpSurfaceWorksWithDevJwtAndRefusesWithout() {
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        ResponseEntity<String> unauth = client.get().uri("/staff/me").retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(unauth.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", "drsiti", "roles", List.of("CLINIC", "ADMIN"), "station_ids", List.of("CLN-ORT"))).retrieve().body(Map.class);
        String jwt = String.valueOf(token.get("access_token"));

        Map<?, ?> me = client.get().uri("/staff/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).header("X-Acting-User", "drsiti").retrieve().body(Map.class);
        assertThat(me.get("acting_user")).isEqualTo("drsiti");

        Map<?, ?> q = client.get().uri("/staff/stations/CLN-ORT/queue").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).retrieve().body(Map.class);
        assertThat(q.containsKey("station") && q.containsKey("counts") && q.containsKey("entries")).isTrue();

        // the stream never ends, so read only the status line and headers (API-S02), then drop the connection
        int streamStatus = openStream("http://localhost:" + port + "/api/v1/staff/stations/CLN-MED/stream", jwt);
        assertThat(streamStatus).isIn(403, 200); // ADMIN role may view any station

        Map<?, ?> kpi = client.get().uri("/admin/kpi/summary").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).retrieve().body(Map.class);
        assertThat(((Number) kpi.get("checked_in")).intValue()).isGreaterThanOrEqualTo(3);
        assertThat(kpi.get("door_to_doctor_median_min")).isNotNull();

        // device key path (T-08): the seeded kiosk key reaches identify; a wrong key does not
        Map<?, ?> identified = client.post().uri("/device/kiosk/identify").header("X-Device-Key", "dev-kiosk-1").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("mrn", "HSI10255")).retrieve().body(Map.class);
        assertThat(identified.get("already_checked_in")).isEqualTo(false); // visit completed, so a new one may start tomorrow
        ResponseEntity<String> badKey = client.post().uri("/device/kiosk/identify").header("X-Device-Key", "wrong").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("mrn", "HSI10255")).retrieve().onStatus(s -> true, (rq, rs) -> { }).toEntity(String.class);
        assertThat(badKey.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        String yaml = client.get().uri("/openapi.yaml").retrieve().body(String.class);
        assertThat(yaml).contains("openapi: 3.1.0");
    }

    @Test
    @Order(6)
    void ticketSeriesAreConfigurableAtRuntimeAndCountersCallOnlyTheirSeries() {
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        String admin = jwt(client, "admin1", List.of("ADMIN"), List.of());
        String manager = jwt(client, "mgr1", List.of("MANAGEMENT"), List.of());

        // the seeded HSI card: A, B, C at the main hall, D for dental; FIRST rule present and off
        Map<?, ?> config = client.get().uri("/admin/config").header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).retrieve().body(Map.class);
        List<String> codes = ((List<?>) config.get("series")).stream().map(x -> String.valueOf(((Map<?, ?>) x).get("code"))).toList();
        assertThat(codes).containsExactly("A", "B", "C", "D");
        Map<?, ?> first = ((List<?>) config.get("rules")).stream().map(x -> (Map<?, ?>) x).filter(r -> "FIRST".equals(r.get("type"))).findFirst().orElseThrow();
        assertThat(first.get("active")).isEqualTo(false);

        // preview (API-A19): category beats department; department picks A or B; dental is redirected
        assertThat(preview(client, admin, Map.of("mrn", "HSI10241"))).isEqualTo("C");
        assertThat(preview(client, admin, Map.of("department", "CLN-MED"))).isEqualTo("B");
        assertThat(preview(client, admin, Map.of("department", "ORTHO"))).isEqualTo("A");
        assertThat(preview(client, admin, Map.of("department", "DENTAL"))).isEqualTo("REDIRECT");
        assertThat(preview(client, admin, Map.of("department", "CLN-MED", "declared_categories", List.of("BLOOD_DONOR")))).isEqualTo("C");
        hisData.upsertPatient(new HisDataService.PatientData("HSI10233", null, "TAN MEI LING", LocalDate.of(1969, 2, 2), "F", null, Set.of("PENSIONER"), "MYS"), "m20", Instant.now());
        hisData.upsertPatient(new HisDataService.PatientData("HSI10312", null, "DAVID MORGAN", LocalDate.of(1958, 3, 3), "M", null, Set.of(), "GBR"), "m21", Instant.now());
        assertThat(preview(client, admin, Map.of("mrn", "HSI10233"))).as("pensioner under 60").isEqualTo("C");
        assertThat(preview(client, admin, Map.of("mrn", "HSI10312"))).as("60+ but not a citizen").isEqualTo("A");

        // MANAGEMENT may read but not change
        ResponseEntity<String> denied = client.put().uri("/admin/rules/" + first.get("id")).header(HttpHeaders.AUTHORIZATION, "Bearer " + manager)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("active", true)).retrieve().onStatus(x -> true, (q, r) -> { }).toEntity(String.class);
        assertThat(denied.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // switch on "registration counter first" and narrow series B to three digits, at runtime
        put(client, admin, "/admin/rules/" + first.get("id"), Map.of("active", true));
        put(client, admin, "/admin/ticket-series/B", Map.of("location_code", "REG-MAIN", "name_bm", "Pangkal 2", "name_en", "Series 2",
                "counters_bm", "Kaunter 5–7", "counters_en", "Counters 5–7", "digits", 3, "ordering", "WEIGHTED", "sort_order", 2));
        try {
            Instant soon = Instant.now().plusSeconds(300);
            hisData.upsertPatient(new HisDataService.PatientData("HSI10290", null, "SITI HAJAR BINTI OMAR", LocalDate.of(1955, 9, 9), "F", null, Set.of(), "MYS"), "m22", Instant.now());
            hisData.upsertPatient(new HisDataService.PatientData("HSI10236", null, "MOHD FAIZAL BIN RAHIM", LocalDate.of(1986, 4, 4), "M", null, Set.of(), "MYS"), "m23", Instant.now());
            hisData.upsertAppointment("APPT-S1", "HSI10290", "MED-OPD", soon, "SCHEDULED", "m24", Instant.now());
            hisData.upsertAppointment("APPT-F1", "HSI10236", "MED-OPD", soon, "SCHEDULED", "m25", Instant.now());

            Actor kiosk = new Actor(Actor.Type.DEVICE, "kiosk-1", null, null, List.of(), List.of(), "t");
            VisitService.CheckInResult siti = visits.checkIn(new VisitService.CheckInCommand(visits.identify("HSI10290", null).patientId(), Visit.Channel.KIOSK,
                    Visit.Presence.PHYSICAL, "ms", false, null, null, kiosk, "REG-MAIN", null, Set.of()));
            VisitService.CheckInResult faizal = visits.checkIn(new VisitService.CheckInCommand(visits.identify("HSI10236", null).patientId(), Visit.Channel.KIOSK,
                    Visit.Presence.PHYSICAL, "ms", false, null, null, kiosk, "REG-MAIN", null, Set.of()));
            assertThat(siti.visit().getTicketNo()).matches("C\\d{4}");
            assertThat(faizal.visit().getTicketNo()).as("series B now three digits").matches("B\\d{3}");
            assertThat(siti.steps()).extracting(JourneyStep::getStationId).containsExactly("REG-01", "CLN-MED");

            // counters call only their series: 1–4 = A (nobody), 5–7 = B, 8–10 = C
            Actor clerk = new Actor(Actor.Type.STAFF, "svc", "clerk2", "REG-C1", List.of("COUNTER"), List.of("REG-01"), "t");
            assertThat(queue.callNext("REG-C1", clerk)).isEmpty();
            QueueEntry b = queue.callNext("REG-C5", clerk).orElseThrow();
            assertThat(b.getTicketNo()).isEqualTo(faizal.visit().getTicketNo());
            QueueEntry c = queue.callNext("REG-C8", clerk).orElseThrow();
            assertThat(c.getTicketNo()).isEqualTo(siti.visit().getTicketNo());

            // EC-23: Siti cannot show her card; the counter sets STANDARD. Number and series stay, the waiting clinic entry later takes weight 1.0
            assertThatThrownBy(() -> queue.changeCategory(siti.visit().getId(), "NOPE", "NO_CARD", clerk)).isInstanceOf(ApiException.class);
            Visit changed = queue.changeCategory(siti.visit().getId(), "STANDARD", "NO_CARD", clerk);
            assertThat(changed.getPriorityCategory()).isEqualTo("STANDARD");
            assertThat(changed.getTicketNo()).isEqualTo(siti.visit().getTicketNo());

            // registration done → the clinic step is live with the same number (one number all day)
            queue.serveComplete(c.getId(), clerk);
            List<QueueEntry> live = queries.liveForVisit(siti.visit().getId());
            assertThat(live).extracting(QueueEntry::getStationId).containsExactly("CLN-MED");
            assertThat(live.get(0).getTicketNo()).isEqualTo(siti.visit().getTicketNo());
            assertThat(live.get(0).getWeight()).isEqualByComparingTo("1.00");
            assertThat(live.get(0).getCategory()).isEqualTo("STANDARD");
            queue.serveComplete(b.getId(), clerk);

            // a REDIRECT rule added at runtime turns a check-in away with its message (EC-24)
            Map<?, ?> redirect = client.post().uri("/admin/ticket-series-rules").header(HttpHeaders.AUTHORIZATION, "Bearer " + admin)
                    .contentType(MediaType.APPLICATION_JSON).body(Map.of("location_code", "REG-MAIN", "kind", "REDIRECT", "values", List.of("CLN-EYE"),
                            "rank", 5, "message_bm", "Klinik mata: daftar di tingkat 3", "message_en", "Eye clinic: register on level 3"))
                    .retrieve().body(Map.class);
            hisData.upsertAppointment("APPT-E1", "HSI10262", "EYE-OPD", soon, "SCHEDULED", "m26", Instant.now());
            UUID lim = visits.identify("HSI10262", null).patientId();
            assertThatThrownBy(() -> visits.checkIn(new VisitService.CheckInCommand(lim, Visit.Channel.KIOSK, Visit.Presence.PHYSICAL, "ms", false, null, null,
                    kiosk, "REG-MAIN", null, Set.of()))).isInstanceOf(ApiException.class).extracting("code").isEqualTo("REDIRECT");
            client.delete().uri("/admin/ticket-series-rules/" + redirect.get("id")).header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).retrieve().toBodilessEntity();
        } finally {
            put(client, admin, "/admin/rules/" + first.get("id"), Map.of("active", false));
            put(client, admin, "/admin/ticket-series/B", Map.of("location_code", "REG-MAIN", "name_bm", "Pangkal 2", "name_en", "Series 2",
                    "counters_bm", "Kaunter 5–7", "counters_en", "Counters 5–7", "digits", 4, "ordering", "WEIGHTED", "sort_order", 2));
        }
    }

    @Test
    @Order(7)
    void clinicScanRecordsArrivalAndArrivalRequiredGatesCalling() {
        // REQ-43 (HOD IT, 10 Dec 2026): the patient scans the slip QR at the clinic counter; the clinic sees who has arrived.
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        String clinic = jwt(client, "drsiti", List.of("CLINIC", "ADMIN"), List.of("CLN-ORT"));
        hisData.upsertPatient(new HisDataService.PatientData("HSI10281", "970808015555", "MOHD HAFIZ BIN ISMAIL", LocalDate.of(1997, 8, 8), "M", "0151234567", Set.of()), "m81", Instant.now());
        hisData.upsertAppointment("APPT-81", "HSI10281", "ORT-OPD", today(10, 15), "SCHEDULED", "m82", Instant.now());
        VisitService.CheckInResult hafiz = visits.checkIn(new VisitService.CheckInCommand(visits.identify("HSI10281", null).patientId(), Visit.Channel.COUNTER,
                Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
        assertThat(queries.entry(queries.liveForVisit(hafiz.visit().getId()).get(0).getId()).orElseThrow().getArrivedAt()).as("not at the clinic yet").isNull();

        // the slip QR carries the tracker URL; the counter's USB scanner types it and sends Enter
        Map<?, ?> first = arrive(client, clinic, "CLN-ORT", hafiz.trackerUrl());
        assertThat(first.get("first_arrival")).isEqualTo(true);
        assertThat(((Map<?, ?>) first.get("entry")).get("arrived_at")).isNotNull();
        assertThat(((Map<?, ?>) first.get("position")).get("ahead")).isNotNull();
        // a second scan, or the typed ticket number, keeps the first time
        assertThat(arrive(client, clinic, "CLN-ORT", hafiz.trackerUrl()).get("first_arrival")).isEqualTo(false);
        assertThat(arrive(client, clinic, "CLN-ORT", hafiz.visit().getTicketNo().toLowerCase()).get("first_arrival")).isEqualTo(false);
        // the journey shows the arrival to the patient (API-P03)
        Map<?, ?> tracker = client.get().uri("/public/visits/" + hafiz.trackerToken()).retrieve().body(Map.class);
        assertThat(((Map<?, ?>) ((List<?>) tracker.get("journey")).get(0)).get("arrived_at")).isNotNull();

        // wrong station (EC-32): 409 naming where the patient is expected; unknown code: 404
        ResponseEntity<String> wrong = client.post().uri("/staff/stations/CLN-MED/arrivals").header(HttpHeaders.AUTHORIZATION, "Bearer " + clinic)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("qr_payload", hafiz.trackerUrl())).retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(wrong.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(wrong.getBody()).contains("NOT_AT_STATION").contains("Klinik Ortopedik");
        ResponseEntity<String> unknown = client.post().uri("/staff/stations/CLN-ORT/arrivals").header(HttpHeaders.AUTHORIZATION, "Bearer " + clinic)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("qr_payload", "http://localhost/t/pt_nobody")).retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(unknown.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        // "arrival required" (API-A20): an un-scanned patient is not callable until the scan
        put(client, clinic, "/admin/stations/CLN-ORT", Map.of("arrival_required", true));
        try {
            hisData.upsertPatient(new HisDataService.PatientData("HSI10301", "540101015566", "HASNAH BINTI ALI", LocalDate.of(1954, 1, 1), "F", "0191234567", Set.of()), "m301", Instant.now());
            hisData.upsertAppointment("APPT-301", "HSI10301", "ORT-OPD", today(11, 30), "SCHEDULED", "m302", Instant.now());
            VisitService.CheckInResult hasnah = visits.checkIn(new VisitService.CheckInCommand(visits.identify("HSI10301", null).patientId(), Visit.Channel.COUNTER,
                    Visit.Presence.PHYSICAL, "ms", true, null, null, COUNTER));
            List<String> eligible = queries.orderedEligible("CLN-ORT").stream().map(QueueEntry::getTicketNo).toList();
            assertThat(eligible).contains(hafiz.visit().getTicketNo()).doesNotContain(hasnah.visit().getTicketNo());
            Map<?, ?> grid = client.get().uri("/staff/stations/CLN-ORT/queue").header(HttpHeaders.AUTHORIZATION, "Bearer " + clinic).retrieve().body(Map.class);
            Map<?, ?> hasnahRow = ((List<?>) grid.get("entries")).stream().map(x -> (Map<?, ?>) x)
                    .filter(r -> hasnah.visit().getTicketNo().equals(r.get("ticket"))).findFirst().orElseThrow();
            assertThat(hasnahRow.get("eligible")).isEqualTo(false);
            assertThat(hasnahRow.get("reason")).isEqualTo("NOT_ARRIVED");

            arrive(client, clinic, "CLN-ORT", hasnah.visit().getTicketNo());
            assertThat(queries.orderedEligible("CLN-ORT").stream().map(QueueEntry::getTicketNo)).contains(hasnah.visit().getTicketNo());
        } finally {
            put(client, clinic, "/admin/stations/CLN-ORT", Map.of("arrival_required", false));
        }
    }

    @Test
    @Order(8)
    void selfPaymentOpensTheEncounterCollectsTheFeeAndIssuesTheNumber() {
        // REQ-39..42 (docs/spec/13) against the in-process HIS service and iPayment fakes (hqs.payment.mode=fake)
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        String admin = jwt(client, "admin1", List.of("ADMIN"), List.of());
        Map<String, Object> regMain = new java.util.HashMap<>(Map.of("name_bm", "Dewan pendaftaran utama", "name_en", "Main registration hall", "own_numbering", false, "active", true));
        regMain.put("self_payment_enabled", true);
        put(client, admin, "/admin/issuing-locations/REG-MAIN", regMain);
        try {
            Instant soon = Instant.now().plus(10, ChronoUnit.MINUTES);
            // exempt at the HIS (pensioner): the number at once, visit flagged self-paid, no payment
            hisData.upsertPatient(new HisDataService.PatientData("HSI10233", "690202015522", "TAN MEI LING", LocalDate.of(1969, 2, 2), "F", "0121234568", Set.of("PENSIONER")), "m233", Instant.now());
            hisData.upsertAppointment("APPT-233", "HSI10233", "MED-OPD", soon, "SCHEDULED", "m234", Instant.now());
            fakeHis.fee("HSI10233", java.math.BigDecimal.ZERO);
            Map<?, ?> tan = selfCheckIn(client, "HSI10233");
            assertThat(((Map<?, ?>) tan.get("payment")).get("state")).isEqualTo("NOT_REQUIRED");
            assertThat(String.valueOf(tan.get("ticket"))).matches("C\\d{4}");
            assertThat(visits.get(UUID.fromString(String.valueOf(tan.get("visit_id")))).isSelfPaid()).isTrue();

            // a paying citizen: PENDING with the hosted page; the signed callback is re-queried, HIS-02 records the receipt, the number is issued
            hisData.upsertPatient(new HisDataService.PatientData("HSI10270", "740606015544", "RAJESWARI A/P MUTHU", LocalDate.of(1974, 6, 6), "F", "0141234567", Set.of("OKU")), "m270", Instant.now());
            hisData.upsertAppointment("APPT-270", "HSI10270", "MED-OPD", soon, "SCHEDULED", "m271", Instant.now());
            Map<?, ?> start = selfCheckIn(client, "HSI10270");
            Map<?, ?> payment = (Map<?, ?>) start.get("payment");
            assertThat(payment.get("state")).isEqualTo("PENDING");
            assertThat(new java.math.BigDecimal(String.valueOf(payment.get("amount")))).isEqualByComparingTo("1.00");
            assertThat(payment.get("pay_url")).asString().startsWith("http://ipayment.fake/pay/");
            assertThat(start.get("ticket")).isNull();
            String intentId = String.valueOf(payment.get("intent_id"));
            assertThat(((Map<?, ?>) selfCheckIn(client, "HSI10270").get("payment")).get("intent_id")).as("idempotent while pending").isEqualTo(intentId);
            String gatewayRef = jdbc.queryForObject("select gateway_ref from payment_intent where id = ?::uuid", String.class, intentId);

            ResponseEntity<String> forged = client.post().uri("/payments/ipayment/callback").contentType(MediaType.APPLICATION_JSON)
                    .header("X-IPayment-Signature", "deadbeef").body("{\"gateway_ref\":\"" + gatewayRef + "\",\"status\":\"PAID\"}")
                    .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
            assertThat(forged.getStatusCode()).as("unsigned callbacks are refused").isEqualTo(HttpStatus.FORBIDDEN);

            fakeIpayment.pay(gatewayRef);
            String body = "{\"gateway_ref\":\"" + gatewayRef + "\",\"ref\":\"" + intentId + "\",\"status\":\"PAID\",\"amount\":\"1.00\",\"paid_at\":\"" + Instant.now() + "\"}";
            Map<?, ?> cb = client.post().uri("/payments/ipayment/callback").contentType(MediaType.APPLICATION_JSON)
                    .header("X-IPayment-Signature", fakeIpayment.sign(body)).body(body).retrieve().body(Map.class);
            assertThat(cb.get("state")).isEqualTo("RECORDED");
            Map<?, ?> done = client.get().uri("/device/kiosk/payments/" + intentId).header("X-Device-Key", "dev-kiosk-1").retrieve().body(Map.class);
            assertThat(((Map<?, ?>) done.get("payment")).get("receipt_no")).asString().startsWith("R-");
            assertThat(String.valueOf(done.get("ticket"))).as("OKU → series C").matches("C\\d{4}");
            assertThat(done.get("tracker_url")).isNotNull();
            Map<?, ?> pub = client.get().uri("/public/payments/" + intentId).retrieve().body(Map.class);
            assertThat(pub.get("state")).isEqualTo("RECORDED");
            assertThat(pub.containsKey("patient")).isFalse();

            // a non-citizen: payment category FOREIGN is handled at the counter (OQ-23 default)
            hisData.upsertPatient(new HisDataService.PatientData("HSI10312", "A12345678", "DAVID MORGAN", LocalDate.of(1960, 3, 3), "M", "0181234567", Set.of(), "GBR"), "m312", Instant.now());
            hisData.upsertAppointment("APPT-312", "HSI10312", "ORT-OPD", soon, "SCHEDULED", "m313", Instant.now());
            fakeHis.paymentCategory("HSI10312", "FOREIGN");
            ResponseEntity<String> foreign = client.post().uri("/device/kiosk/self-checkin").header("X-Device-Key", "dev-kiosk-1").contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("identify_ref", visits.identify("HSI10312", null).patientId().toString(), "language", "ms"))
                    .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
            assertThat(foreign.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(foreign.getBody()).contains("COUNTER_REQUIRED");

            // HIS-02 outage (EC-26): the paid patient still gets the number; the record is retried by the sweep
            hisData.upsertAppointment("APPT-1B", "HSI10255", "ORT-OPD", soon, "SCHEDULED", "m1b", Instant.now());
            fakeHis.failNextPayment();
            Map<?, ?> nur = selfCheckIn(client, "HSI10255");
            String nurIntent = String.valueOf(((Map<?, ?>) nur.get("payment")).get("intent_id"));
            String nurRef = jdbc.queryForObject("select gateway_ref from payment_intent where id = ?::uuid", String.class, nurIntent);
            fakeIpayment.pay(nurRef);
            String nurBody = "{\"gateway_ref\":\"" + nurRef + "\",\"ref\":\"" + nurIntent + "\",\"status\":\"PAID\",\"amount\":\"1.00\",\"paid_at\":\"" + Instant.now() + "\"}";
            Map<?, ?> nurCb = client.post().uri("/payments/ipayment/callback").contentType(MediaType.APPLICATION_JSON)
                    .header("X-IPayment-Signature", fakeIpayment.sign(nurBody)).body(nurBody).retrieve().body(Map.class);
            assertThat(nurCb.get("state")).isEqualTo("RECORD_FAILED");
            Map<?, ?> nurPoll = client.get().uri("/device/kiosk/payments/" + nurIntent).header("X-Device-Key", "dev-kiosk-1").retrieve().body(Map.class);
            assertThat(String.valueOf(nurPoll.get("ticket"))).as("number issued although the HIS record failed").matches("A\\d{4}");
            assertThat(((Map<?, ?>) nurPoll.get("payment")).get("receipt_no")).isNull();
            paymentService.sweep();
            Map<?, ?> nurAfter = client.get().uri("/device/kiosk/payments/" + nurIntent).header("X-Device-Key", "dev-kiosk-1").retrieve().body(Map.class);
            assertThat(((Map<?, ?>) nurAfter.get("payment")).get("state")).isEqualTo("RECORDED");
            assertThat(((Map<?, ?>) nurAfter.get("payment")).get("receipt_no")).isNotNull();
        } finally {
            regMain.put("self_payment_enabled", false);
            put(client, admin, "/admin/issuing-locations/REG-MAIN", regMain);
        }
    }

    @Test
    @Order(9)
    void phoneSelfCheckInFromThePosterQr() {
        // SCR-10 / API-P01 + API-P15 (docs/spec/13 phone path): poster code, lookup by IC, payment on the same phone, return to the tracker
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
        String admin = jwt(client, "admin1", List.of("ADMIN"), List.of());
        Map<String, Object> regMain = new java.util.HashMap<>(Map.of("name_bm", "Dewan pendaftaran utama", "name_en", "Main registration hall", "own_numbering", false, "active", true));
        regMain.put("self_payment_enabled", true);
        put(client, admin, "/admin/issuing-locations/REG-MAIN", regMain);
        try {
            // Lim: eye clinic appointment in ten minutes, IC on file, never checked in
            hisData.upsertPatient(new HisDataService.PatientData("HSI10262", "810707015599", "LIM WEI JIAN", LocalDate.of(1981, 7, 7), "M", "0161234567", Set.of()), "m90", Instant.now());
            hisData.upsertAppointment("APPT-E1", "HSI10262", "EYE-OPD", Instant.now().plus(10, ChronoUnit.MINUTES), "SCHEDULED", "m91", Instant.now());
            Map<?, ?> poster = client.get().uri("/admin/issuing-locations/REG-MAIN/poster").header(HttpHeaders.AUTHORIZATION, "Bearer " + admin).retrieve().body(Map.class);
            String kod = String.valueOf(poster.get("poster_code"));
            assertThat(kod).hasSize(10);
            assertThat(String.valueOf(poster.get("url"))).contains("/daftar?lokasi=REG-MAIN&kod=" + kod);

            ResponseEntity<String> forged = lookup(client, "nope", Map.of("mrn", "HSI10262"));
            assertThat(forged.getStatusCode()).as("a guessed location without the poster is refused").isEqualTo(HttpStatus.FORBIDDEN);

            // lookup by IC, dashes as typed
            ResponseEntity<String> found = lookup(client, kod, Map.of("ic", "810707-01-5599"));
            assertThat(found.getStatusCode()).isEqualTo(HttpStatus.OK);
            Map<?, ?> lk = json(found.getBody());
            assertThat(String.valueOf(lk.get("lookup_token"))).startsWith("pa_");
            assertThat(((Map<?, ?>) lk.get("patient")).get("masked_name")).asString().matches("L[*]+ W[*]+ J[*]+");
            assertThat(((Map<?, ?>) lk.get("location")).get("self_payment")).isEqualTo(true);
            assertThat(lk.get("already_checked_in")).isEqualTo(false);

            ResponseEntity<String> start = client.post().uri("/public/self-checkin").contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("lookup_token", lk.get("lookup_token"), "location_code", "REG-MAIN", "poster_code", kod, "language", "ms"))
                    .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
            assertThat(start.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
            Map<?, ?> payment = (Map<?, ?>) json(start.getBody()).get("payment");
            assertThat(payment.get("state")).isEqualTo("PENDING");
            String intentId = String.valueOf(payment.get("intent_id"));
            String gatewayRef = jdbc.queryForObject("select gateway_ref from payment_intent where id = ?::uuid", String.class, intentId);
            fakeIpayment.pay(gatewayRef);

            // the hosted page sends the phone back: the QMS re-queries, records, checks in and redirects to the tracker
            ResponseEntity<Void> back = client.get().uri("/public/payments/" + intentId + "/return").retrieve().onStatus(s -> true, (q, s) -> { }).toBodilessEntity();
            assertThat(back.getStatusCode()).isEqualTo(HttpStatus.FOUND);
            assertThat(String.valueOf(back.getHeaders().getLocation())).contains("/t/pt_");
            Map<?, ?> pub = client.get().uri("/public/payments/" + intentId).retrieve().body(Map.class);
            assertThat(pub.get("state")).isEqualTo("RECORDED");
            Visit lim = visits.get(UUID.fromString(String.valueOf(jdbc.queryForObject("select visit_id from payment_intent where id = ?::uuid", String.class, intentId))));
            assertThat(lim.getCheckInChannel()).isEqualTo(Visit.Channel.SELF_QR);
            assertThat(lim.isSelfPaid()).isTrue();

            // a second lookup now hands the tracker token
            Map<?, ?> again = json(lookup(client, kod, Map.of("mrn", "HSI10262")).getBody());
            assertThat(again.get("already_checked_in")).isEqualTo(true);
            assertThat(String.valueOf(again.get("tracker_token"))).startsWith("pt_");

            // five failed lookups from one address, then 429 (docs/spec/08 §3)
            for (int i = 0; i < 5; i++) {
                assertThat(lookup(client, kod, Map.of("mrn", "NOPE" + i)).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            }
            assertThat(lookup(client, kod, Map.of("mrn", "HSI10262")).getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        } finally {
            regMain.put("self_payment_enabled", false);
            put(client, admin, "/admin/issuing-locations/REG-MAIN", regMain);
        }
    }

    private static ResponseEntity<String> lookup(RestClient client, String posterCode, Map<String, String> who) {
        Map<String, Object> body = new java.util.HashMap<>(who);
        body.put("location_code", "REG-MAIN");
        body.put("poster_code", posterCode);
        body.put("language", "ms");
        return client.post().uri("/public/appointments/lookup").contentType(MediaType.APPLICATION_JSON).body(body)
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
    }

    private static Map<?, ?> json(String body) {
        try {
            return new tools.jackson.databind.ObjectMapper().readValue(body, Map.class);
        } catch (RuntimeException e) {
            throw new IllegalStateException("not JSON: " + body, e);
        }
    }

    private Map<?, ?> selfCheckIn(RestClient client, String mrn) {
        return client.post().uri("/device/kiosk/self-checkin").header("X-Device-Key", "dev-kiosk-1").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("identify_ref", visits.identify(mrn, null).patientId().toString(), "language", "ms")).retrieve().body(Map.class);
    }

    private static Map<?, ?> arrive(RestClient client, String jwt, String stationId, String payload) {
        return client.post().uri("/staff/stations/" + stationId + "/arrivals").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("qr_payload", payload)).retrieve().body(Map.class);
    }

    private static String jwt(RestClient client, String user, List<String> roles, List<String> stations) {
        Map<?, ?> token = client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", user, "roles", roles, "station_ids", stations)).retrieve().body(Map.class);
        return String.valueOf(token.get("access_token"));
    }

    private static String preview(RestClient client, String jwt, Map<String, Object> body) {
        Map<?, ?> r = client.post().uri("/admin/ticket-series/preview").header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt)
                .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(Map.class);
        if (r.get("redirect") != null) {
            return "REDIRECT";
        }
        return String.valueOf(((Map<?, ?>) r.get("series")).get("code"));
    }

    private static void put(RestClient client, String jwt, String uri, Map<String, Object> body) {
        client.put().uri(uri).header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).contentType(MediaType.APPLICATION_JSON).body(body).retrieve().toBodilessEntity();
    }

    /** Opens an SSE endpoint, returns its HTTP status and closes the body without waiting for the stream to end. */
    private static int openStream(String url, String jwt) {
        try (java.net.http.HttpClient http = java.net.http.HttpClient.newHttpClient()) {
            java.net.http.HttpRequest req = java.net.http.HttpRequest.newBuilder(java.net.URI.create(url))
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt).header(HttpHeaders.ACCEPT, MediaType.TEXT_EVENT_STREAM_VALUE)
                    .timeout(java.time.Duration.ofSeconds(10)).GET().build();
            java.net.http.HttpResponse<java.io.InputStream> res = http.send(req, java.net.http.HttpResponse.BodyHandlers.ofInputStream());
            res.body().close();
            return res.statusCode();
        } catch (java.io.IOException | InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}
