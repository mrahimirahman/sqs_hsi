package my.gov.moh.hqs.adapter.mock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Consumes {@code qms.events} (MSG-10..13) and records the {@code qms_visit_link} rows the pilot adapter writes
 * into the HIS schema (ADR-0017). In the {@code mock} profile they are kept in memory and logged.
 */
@Component
public class OutboundRecorder {

    private static final Logger log = LoggerFactory.getLogger(OutboundRecorder.class);

    @Configuration
    static class Bindings {
        @Bean
        Declarables outboundQueue(@Value("${hqs.events.outbound-exchange}") String exchange, @Value("${hqs.events.outbound-queue}") String queue) {
            Queue q = QueueBuilder.durable(queue).build();
            Binding b = BindingBuilder.bind(q).to(new TopicExchange(exchange, true, false)).with("qms.visit.#");
            return new Declarables(q, b);
        }
    }

    private final List<Map<String, Object>> rows = new CopyOnWriteArrayList<>();

    @RabbitListener(queues = "${hqs.events.outbound-queue}")
    public void on(Map<String, Object> envelope) {
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) envelope.getOrDefault("payload", Map.of());
        String type = String.valueOf(envelope.get("type"));
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("event", type);
        row.put("seq", envelope.get("id"));
        row.put("qms_visit_id", payload.get("visit_id"));
        row.put("ticket_no", payload.get("ticket"));
        row.put("station_code", payload.get("station_id"));
        row.put("checked_in_at", "qms.visit.checked_in".equals(type) ? payload.get("checked_in_at") : null);
        row.put("called_at", payload.get("called_at"));
        row.put("serve_start_at", payload.get("serve_start"));
        row.put("serve_end_at", payload.get("serve_end"));
        row.put("completed_at", payload.get("completed_at"));
        row.put("service_point", payload.get("service_point"));
        rows.add(row);
        log.info("qms_visit_link <- {} visit={} ticket={}", type, payload.get("visit_id"), payload.get("ticket"));
    }

    public List<Map<String, Object>> rows() {
        return new ArrayList<>(rows);
    }
}
