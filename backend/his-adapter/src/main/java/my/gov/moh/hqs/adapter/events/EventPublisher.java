package my.gov.moh.hqs.adapter.events;

import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** Publishes canonical HIS events (MSG-01..08) with the envelope of docs/spec/05 §5. */
@Component
public class EventPublisher {

    @Configuration
    static class Amqp {
        @Bean
        MessageConverter jsonMessageConverter() {
            return new JacksonJsonMessageConverter();
        }

        @Bean
        Declarables exchanges(@Value("${hqs.events.inbound-exchange}") String inbound, @Value("${hqs.events.outbound-exchange}") String outbound) {
            return new Declarables(new TopicExchange(inbound, true, false), new TopicExchange(outbound, true, false));
        }
    }

    private final RabbitTemplate rabbit;
    private final String exchange;
    private final String facility;
    private final Clock clock;

    public EventPublisher(RabbitTemplate rabbit, @Value("${hqs.events.inbound-exchange}") String exchange,
                          @Value("${hqs.facility}") String facility, @Value("${hqs.timezone}") String timezone) {
        this.rabbit = rabbit;
        this.exchange = exchange;
        this.facility = facility;
        this.clock = Clock.system(ZoneId.of(timezone));
    }

    public Map<String, Object> publish(String type, String txnType, String txnId, Map<String, Object> payload) {
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("id", UUID.randomUUID().toString());
        envelope.put("type", type);
        envelope.put("schema_version", 1);
        envelope.put("occurred_at", OffsetDateTime.now(clock).toString());
        envelope.put("facility", facility);
        envelope.put("source", Map.of("system", "HIS", "txn_id", txnId, "txn_type", txnType));
        envelope.put("payload", payload);
        rabbit.convertAndSend(exchange, type, envelope);
        return envelope;
    }
}
