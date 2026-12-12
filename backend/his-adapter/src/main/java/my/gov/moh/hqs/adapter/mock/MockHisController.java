package my.gov.moh.hqs.adapter.mock;

import my.gov.moh.hqs.adapter.events.EventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Mock HIS (docs/spec/05 §9): emits canonical events from the canonical dataset so the skeleton runs without the
 * real HIS. Active only in the {@code mock} profile. Outbound events received from qms-core are kept in memory
 * as the {@code qms_visit_link} rows the real adapter would write.
 */
@RestController
@RequestMapping("/mock")
@Profile("mock")
public class MockHisController {

    private final EventPublisher publisher;
    private final OutboundRecorder outbound;
    private final Clock clock = Clock.system(ZoneId.of("Asia/Kuala_Lumpur"));

    /** Canonical patients (docs/spec/01 §7). Names are fictional. */
    static final Map<String, Map<String, Object>> PATIENTS = new LinkedHashMap<>();

    static {
        add("HSI10255", "920101015566", "NUR AINA BINTI KAMAL", "1992-01-01", "F", "0123456789", List.of());
        add("HSI10241", "580505015577", "AHMAD SABRI BIN YUSOF", "1958-05-05", "M", "0198765432", List.of());
        add("HSI10266", "880303015588", "KHAIRUL ANUAR BIN HASSAN", "1988-03-03", "M", "0171234567", List.of());
        add("HSI10262", "810707015599", "LIM WEI JIAN", "1981-07-07", "M", "0161234567", List.of());
        add("HSI10290", "650909015511", "SITI HAJAR BINTI OMAR", "1965-09-09", "F", "0131234567", List.of());
        add("HSI10233", "690202015522", "TAN MEI LING", "1969-02-02", "F", "0121234568", List.of("PENSIONER")); // pesara under 60
        add("HSI10236", "860404015533", "MOHD FAIZAL BIN RAHIM", "1986-04-04", "M", "0111234567", List.of());
        add("HSI10270", "740606015544", "RAJESWARI A/P MUTHU", "1974-06-06", "F", "0141234567", List.of("OKU"));
        add("HSI10281", "970808015555", "MOHD HAFIZ BIN ISMAIL", "1997-08-08", "M", "0151234567", List.of());
        add("HSI10301", "540101015566", "HASNAH BINTI ALI", "1954-01-01", "F", "0191234567", List.of());
        add("HSI10312", "A12345678", "DAVID MORGAN", "1960-03-03", "M", "0181234567", List.of(), "GBR"); // 60+ but not a citizen
        // REQ-62 family group: a mother brings two children to the same clinic (the mother is not a patient)
        add("HSI10401", "190505011234", "AISYAH BINTI KAMAL", "2019-05-05", "F", "0171234567", List.of());
        add("HSI10402", "210707011235", "ADAM BIN KAMAL", "2021-07-07", "M", "0171234567", List.of());
    }

    private static void add(String mrn, String ic, String name, String dob, String sex, String phone, List<String> flags) {
        add(mrn, ic, name, dob, sex, phone, flags, "MYS");
    }

    /** {@code nationality} mirrors the HIS persons.nation_code; PENSIONER mirrors occupation_code = pension (entitlement PE). */
    private static void add(String mrn, String ic, String name, String dob, String sex, String phone, List<String> flags, String nationality) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("mrn", mrn);
        p.put("ic", ic);
        p.put("name", name);
        p.put("dob", dob);
        p.put("sex", sex);
        p.put("phone", phone);
        p.put("flags", flags);
        p.put("nationality", nationality);
        PATIENTS.put(mrn, p);
    }

    public MockHisController(EventPublisher publisher, OutboundRecorder outbound) {
        this.publisher = publisher;
        this.outbound = outbound;
    }

    public record Emit(String mrn, String station, String at, Integer items, String apptId, String orderId) {
    }

    @PostMapping("/emit/adt")
    public Map<String, Object> adt(@RequestBody Emit req) {
        Map<String, Object> p = PATIENTS.get(req.mrn());
        if (p == null) {
            p = new LinkedHashMap<>(Map.of("mrn", req.mrn(), "name", "[PATIENT " + req.mrn() + "]", "flags", List.of()));
        }
        return publisher.publish("his.patient.upserted", "ADT_A08", "ADT-" + req.mrn() + "-" + System.currentTimeMillis(), p);
    }

    @PostMapping("/emit/siu")
    public Map<String, Object> siu(@RequestBody Emit req) {
        String apptId = req.apptId() != null ? req.apptId() : "APPT-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_appt_id", apptId);
        p.put("mrn", req.mrn());
        p.put("station_his_code", req.station() == null ? "ORT-OPD" : req.station());
        p.put("scheduled_at", at(req.at()).toString());
        p.put("status", "SCHEDULED");
        return publisher.publish("his.appointment.upserted", "SIU_S12", "SIU-" + apptId, p);
    }

    @PostMapping("/emit/orm")
    public Map<String, Object> orm(@RequestBody Emit req) {
        String orderId = req.orderId() != null ? req.orderId() : "LAB-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_order_id", orderId);
        p.put("mrn", req.mrn());
        p.put("station_his_code", "LAB-OPD");
        p.put("ordered_at", OffsetDateTime.now(clock).toString());
        return publisher.publish("his.lab.ordered", "ORM_O01", "ORM-" + orderId, p);
    }

    /** A test of a lab order: code and display name only (no results ever travel to the QMS). */
    public record LabTest(String code, String name) {
    }

    /**
     * {@code POST /mock/emit/lab-order}: MSG-04 with the lab fields (V16). {@code preClinic} true is a "pre-clinic blood
     * test" ordered in advance (lab before the clinic, the clinic waits for the result); false or absent while the patient
     * is with the doctor puts the lab after the clinic. {@code serviceDate} (yyyy-MM-dd) orders for another day.
     */
    public record LabOrderEmit(String mrn, String orderId, String apptId, List<Object> tests, Boolean fasting, Boolean preClinic,
                               Boolean waitForResult, String priority, String station, String serviceDate) {
    }

    /** Fixture tests when the caller names none: a fasting blood sugar and lipid panel, the usual pre-clinic pair. */
    static final List<LabTest> DEFAULT_TESTS = List.of(new LabTest("FBS", "Fasting blood sugar"), new LabTest("LIPID", "Lipid profile"));

    @PostMapping("/emit/lab-order")
    public Map<String, Object> labOrder(@RequestBody LabOrderEmit req) {
        String orderId = req.orderId() != null ? req.orderId() : "LAB-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_order_id", orderId);
        p.put("mrn", req.mrn());
        p.put("station_his_code", req.station() == null ? "LAB-OPD" : req.station());
        p.put("ordered_at", OffsetDateTime.now(clock).toString());
        p.put("tests", tests(req.tests()));
        p.put("fasting", Boolean.TRUE.equals(req.fasting()));
        if (req.preClinic() != null) {
            p.put("pre_clinic", req.preClinic());
        }
        if (req.waitForResult() != null) {
            p.put("wait_for_result", req.waitForResult());
        }
        p.put("priority", req.priority() == null ? "ROUTINE" : req.priority().toUpperCase());
        if (req.apptId() != null) {
            p.put("his_appt_id", req.apptId());
        }
        if (req.serviceDate() != null) {
            p.put("service_date", req.serviceDate());
        }
        return publisher.publish("his.lab.ordered", "ORM_O01", "ORM-" + orderId, p);
    }

    public record LabResultEmit(String orderId) {
    }

    /** {@code POST /mock/emit/lab-result}: MSG-09 his.lab.result_ready (no values, only that the result is available). */
    @PostMapping("/emit/lab-result")
    public Map<String, Object> labResult(@RequestBody LabResultEmit req) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_order_id", req.orderId());
        p.put("result_ready_at", OffsetDateTime.now(clock).toString());
        return publisher.publish("his.lab.result_ready", "ORU_R01", "ORU-" + req.orderId(), p);
    }

    /** Tests as given ({code, name} objects or plain codes), else the fixture pair. */
    static List<Map<String, Object>> tests(List<Object> given) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (given == null || given.isEmpty()) {
            DEFAULT_TESTS.forEach(t -> out.add(Map.of("code", t.code(), "name", t.name())));
            return out;
        }
        for (Object t : given) {
            if (t instanceof Map<?, ?> m) {
                Object code = m.get("code");
                Object name = m.get("name");
                String c = String.valueOf(code != null ? code : name);
                out.add(Map.of("code", c, "name", String.valueOf(name != null ? name : c)));
            } else if (t != null) {
                out.add(Map.of("code", t.toString(), "name", t.toString()));
            }
        }
        return out;
    }

    @PostMapping("/emit/rde")
    public Map<String, Object> rde(@RequestBody Emit req) {
        String orderId = req.orderId() != null ? req.orderId() : "RX-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_order_id", orderId);
        p.put("mrn", req.mrn());
        p.put("station_his_code", "PHM-OPD");
        p.put("items_count", req.items() == null ? 3 : req.items());
        p.put("issued_at", OffsetDateTime.now(clock).toString());
        p.put("clinic_his_code", req.station() == null ? "ORT-OPD" : req.station());
        return publisher.publish("his.prescription.issued", "RDE_O11", "RDE-" + orderId, p);
    }

    @PostMapping("/emit/charge")
    public Map<String, Object> charge(@RequestBody Emit req) {
        String chargeId = req.orderId() != null ? req.orderId() : "BILL-" + UUID.randomUUID().toString().substring(0, 8);
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("his_charge_id", chargeId);
        p.put("mrn", req.mrn());
        p.put("station_his_code", "BILL");
        p.put("posted_at", OffsetDateTime.now(clock).toString());
        p.put("payment_status", "UNPAID");
        return publisher.publish("his.charge.posted", "DFT_P03", "DFT-" + chargeId, p);
    }

    /** Replays the demo day: all patients registered, two orthopaedic appointments at 10:00 for the demo pair. */
    @PostMapping("/scenario/{name}")
    public List<Map<String, Object>> scenario(@PathVariable String name) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String mrn : PATIENTS.keySet()) {
            out.add(adt(new Emit(mrn, null, null, null, null, null)));
        }
        if ("demo".equals(name) || "day".equals(name)) {
            out.add(siu(new Emit("HSI10255", "ORT-OPD", "10:00", null, "APPT-A1024", null)));
            out.add(siu(new Emit("HSI10241", "ORT-OPD", "10:00", null, "APPT-P0024", null)));
            out.add(siu(new Emit("HSI10266", "ORT-OPD", "10:30", null, "APPT-A1031", null)));
        }
        if ("day".equals(name)) {
            out.add(siu(new Emit("HSI10262", "OG-OPD", "11:00", null, "APPT-A1033", null)));
            out.add(siu(new Emit("HSI10290", "ORT-OPD", "10:30", null, "APPT-P0031", null)));
            out.add(siu(new Emit("HSI10233", "MED-OPD", "09:00", null, "APPT-A1029", null)));
            out.add(siu(new Emit("HSI10236", "EYE-OPD", "09:00", null, "APPT-A1030", null)));
            out.add(siu(new Emit("HSI10270", "MED-OPD", "09:30", null, "APPT-P0027", null)));
            out.add(siu(new Emit("HSI10281", "ORT-OPD", "10:15", null, "APPT-A1040", null)));
            out.add(siu(new Emit("HSI10301", "ORT-OPD", "11:30", null, "APPT-HASNAH", null)));
        }
        return out;
    }

    /** What the real adapter would have written to {@code qms_visit_link} (docs/spec/05 §4). */
    @GetMapping("/outbound")
    public List<Map<String, Object>> outbound() {
        return outbound.rows();
    }

    private OffsetDateTime at(String hhmm) {
        // "HH:mm" is today; a full local date-time ("2026-12-12T09:30") books another day, e.g. for the reminder run
        if (hhmm != null && hhmm.contains("T")) return java.time.LocalDateTime.parse(hhmm).atZone(clock.getZone()).toOffsetDateTime();
        LocalTime t = hhmm == null ? LocalTime.of(10, 0) : LocalTime.parse(hhmm.length() == 4 ? "0" + hhmm : hhmm);
        return ZonedDateTime.of(LocalDate.now(clock), t, clock.getZone()).toOffsetDateTime();
    }
}
