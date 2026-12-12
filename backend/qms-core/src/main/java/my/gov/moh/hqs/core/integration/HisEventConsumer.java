package my.gov.moh.hqs.core.integration;

import my.gov.moh.hqs.core.visit.HisDataService;
import my.gov.moh.hqs.core.visit.HisOrder;
import my.gov.moh.hqs.core.visit.LabOrder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Applies canonical HIS events (docs/spec/05 §5). Idempotent on the envelope {@code id}; the handler runs in one
 * transaction with the visit module, so a failure leaves nothing half-applied and the message is retried.
 */
@Component
public class HisEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(HisEventConsumer.class);

    private final HisDataService hisData;
    private final IntegrationMessage.Repository messages;
    private final Clock clock;

    public HisEventConsumer(HisDataService hisData, IntegrationMessage.Repository messages, Clock clock) {
        this.hisData = hisData;
        this.messages = messages;
        this.clock = clock;
    }

    @RabbitListener(queues = "${hqs.events.inbound-queue}")
    @Transactional
    public void on(Map<String, Object> envelope) {
        String id = str(envelope.get("id"));
        String type = str(envelope.get("type"));
        if (id == null || type == null) {
            log.warn("event without id or type ignored: {}", envelope.keySet());
            return;
        }
        Optional<IntegrationMessage> seen = messages.findByDirectionAndControlId("IN", id);
        if (seen.isPresent() && "APPLIED".equals(seen.get().getStatus())) {
            seen.get().duplicate();
            return;
        }
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) envelope.getOrDefault("payload", Map.of());
        Instant occurredAt = parseInstant(str(envelope.get("occurred_at")));
        IntegrationMessage m = seen.orElseGet(() -> messages.save(new IntegrationMessage("IN", type, id, Instant.now(clock), payload, reference(type, payload))));
        try {
            apply(type, payload, id, occurredAt);
            m.applied();
        } catch (RuntimeException e) {
            m.failed(e.getMessage());
            log.warn("failed to apply {} {}: {}", type, id, e.getMessage());
            throw e;
        }
    }

    void apply(String type, Map<String, Object> p, String id, Instant occurredAt) {
        switch (type) {
            case "his.patient.upserted" -> hisData.upsertPatient(new HisDataService.PatientData(
                    str(p.get("mrn")), str(p.get("ic")), str(p.get("name")), parseDate(str(p.get("dob"))), str(p.get("sex")), str(p.get("phone")), flags(p.get("flags")), str(p.get("nationality"))), id, occurredAt);
            case "his.appointment.upserted" -> hisData.upsertAppointment(str(p.get("his_appt_id")), str(p.get("mrn")), str(p.get("station_his_code")),
                    parseInstant(str(p.get("scheduled_at"))), str(p.get("status")), id, occurredAt);
            case "his.appointment.cancelled" -> hisData.cancelAppointment(str(p.get("his_appt_id")), id, occurredAt);
            case "his.lab.ordered" -> hisData.upsertLabOrder(str(p.get("his_order_id")), str(p.get("mrn")), str(p.get("station_his_code")),
                    parseInstant(str(p.get("ordered_at"))), labDetails(p), id, occurredAt);
            case "his.lab.cancelled" -> hisData.cancelOrder(str(p.get("his_order_id")));
            case "his.lab.result_ready" -> hisData.labResultReady(str(p.get("his_order_id")),
                    p.get("result_ready_at") == null ? null : parseInstant(str(p.get("result_ready_at"))));
            case "his.prescription.issued" -> hisData.upsertOrder(str(p.get("his_order_id")), str(p.get("mrn")), HisOrder.Kind.PRESCRIPTION, str(p.get("station_his_code")),
                    p.get("items_count") instanceof Number n ? n.intValue() : 1, parseInstant(str(p.get("issued_at"))), id, occurredAt);
            case "his.charge.posted" -> hisData.upsertOrder(str(p.get("his_charge_id")), str(p.get("mrn")), HisOrder.Kind.CHARGE, str(p.get("station_his_code")), 1,
                    parseInstant(str(p.get("posted_at"))), id, occurredAt);
            case "his.charge.reversed", "his.charge.settled" -> hisData.cancelOrder(str(p.get("his_charge_id")));
            default -> log.info("unhandled HIS event type {}", type);
        }
    }

    /**
     * MSG-04 lab fields (V16): {@code tests} as [{code, name}] or plain codes, {@code fasting}, {@code pre_clinic},
     * {@code wait_for_result}, {@code priority} (ROUTINE, URGENT), {@code his_appt_id} and {@code service_date}.
     */
    static HisDataService.LabDetails labDetails(Map<String, Object> p) {
        List<LabOrder.Test> tests = new java.util.ArrayList<>();
        if (p.get("tests") instanceof List<?> list) {
            for (Object t : list) {
                if (t instanceof Map<?, ?> m) {
                    String code = str(m.get("code"));
                    String name = str(m.get("name"));
                    if (code != null || name != null) {
                        tests.add(new LabOrder.Test(code == null ? name : code, name == null ? code : name));
                    }
                } else if (t != null) {
                    tests.add(new LabOrder.Test(t.toString(), t.toString()));
                }
            }
        }
        LabOrder.Priority priority = "URGENT".equalsIgnoreCase(str(p.get("priority"))) || "STAT".equalsIgnoreCase(str(p.get("priority")))
                ? LabOrder.Priority.URGENT : LabOrder.Priority.ROUTINE;
        String date = str(p.get("service_date"));
        return new HisDataService.LabDetails(tests, Boolean.TRUE.equals(bool(p.get("fasting"))), bool(p.get("pre_clinic")), bool(p.get("wait_for_result")),
                priority, str(p.get("his_appt_id")), parseDate(date));
    }

    private static Boolean bool(Object o) {
        if (o == null) {
            return null;
        }
        return o instanceof Boolean b ? b : Boolean.valueOf(o.toString());
    }

    private static String reference(String type, Map<String, Object> p) {
        Object ref = p.getOrDefault("his_appt_id", p.getOrDefault("his_order_id", p.getOrDefault("his_charge_id", p.get("mrn"))));
        return type + (ref == null ? "" : " " + ref);
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }

    private Instant parseInstant(String s) {
        if (s == null || s.isBlank()) {
            return Instant.now(clock);
        }
        try {
            return java.time.OffsetDateTime.parse(s).toInstant();
        } catch (java.time.format.DateTimeParseException e) {
            return Instant.parse(s);
        }
    }

    private static LocalDate parseDate(String s) {
        return s == null || s.isBlank() ? null : LocalDate.parse(s);
    }

    @SuppressWarnings("unchecked")
    private static Set<String> flags(Object o) {
        if (o instanceof List<?> l) {
            return new HashSet<>((List<String>) l);
        }
        return o == null ? null : Set.of(o.toString());
    }
}
