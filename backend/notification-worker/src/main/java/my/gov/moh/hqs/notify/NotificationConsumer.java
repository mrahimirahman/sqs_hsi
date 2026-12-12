package my.gov.moh.hqs.notify;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * T-13: consumes the events that trigger notifications (docs/spec/07 §3) and hands them to the configured
 * provider. The {@code log} provider writes one line per event with the visit id and ticket only, never PII.
 */
@Component
public class NotificationConsumer {

    private static final Logger log = LoggerFactory.getLogger(NotificationConsumer.class);

    @Configuration
    static class Amqp {
        @Bean
        MessageConverter jsonMessageConverter() {
            return new JacksonJsonMessageConverter();
        }

        @Bean
        Declarables notificationQueue(@Value("${hqs.events.exchange}") String exchange, @Value("${hqs.events.queue}") String queue) {
            TopicExchange ex = new TopicExchange(exchange, true, false);
            Queue q = QueueBuilder.durable(queue).build();
            return new Declarables(ex, q,
                    BindingBuilder.bind(q).to(ex).with("tracker.called"),
                    BindingBuilder.bind(q).to(ex).with("entry.recalled"),
                    BindingBuilder.bind(q).to(ex).with("qms.notify.#"),
                    BindingBuilder.bind(q).to(ex).with("qms.visit.completed"),
                    BindingBuilder.bind(q).to(ex).with("his.appointment.upserted"));
        }
    }

    public interface Provider {
        void send(String kind, String visitId, String ticket, Map<String, Object> payload);
    }

    private final List<Provider> providers;

    public NotificationConsumer(List<Provider> providers) {
        this.providers = providers;
    }

    @RabbitListener(queues = "${hqs.events.queue}")
    public void on(Map<String, Object> envelope) {
        String type = String.valueOf(envelope.get("type"));
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) envelope.getOrDefault("payload", Map.of());
        String kind = switch (type) {
            case "tracker.called" -> "CALLED"; // carries the station name and room label (docs/spec/04 EV-10)
            case "entry.recalled" -> "RECALLED";
            case "qms.notify.five_left" -> "FIVE_LEFT";
            case "qms.notify.appointment_reminder" -> "APPOINTMENT_REMINDER"; // day before; clinic, time and check-in link only
            case "qms.visit.completed" -> "VISIT_DONE";
            case "his.appointment.upserted" -> "REMINDER_SCHEDULE";
            default -> null;
        };
        if (kind == null) {
            return;
        }
        Object aggregate = envelope.get("aggregate");
        // an appointment reminder belongs to a reminder row (its aggregate), not to a visit
        String visitId = "APPOINTMENT_REMINDER".equals(kind) ? null
                : payload.get("visit_id") != null ? String.valueOf(payload.get("visit_id"))
                : aggregate instanceof Map<?, ?> a ? String.valueOf(a.get("id")) : "?";
        String ticket = String.valueOf(payload.getOrDefault("ticket", "?"));
        for (Provider p : providers) {
            try {
                p.send(kind, visitId, ticket, payload);
            } catch (RuntimeException e) {
                log.warn("provider {} failed for {} {}: {}", p.getClass().getSimpleName(), kind, visitId, e.getMessage());
            }
        }
    }
}
