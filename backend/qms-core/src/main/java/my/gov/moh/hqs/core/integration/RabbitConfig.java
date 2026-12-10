package my.gov.moh.hqs.core.integration;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Declarables;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.support.converter.JacksonJsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Exchanges and queues of docs/spec/05 §5: {@code his.events} inbound, {@code qms.events} outbound. */
@Configuration
public class RabbitConfig {

    @Bean
    public MessageConverter jsonMessageConverter() {
        return new JacksonJsonMessageConverter();
    }

    @Bean
    public Declarables qmsDeclarables(HqsProperties props) {
        TopicExchange inbound = new TopicExchange(props.getEvents().getInboundExchange(), true, false);
        TopicExchange outbound = new TopicExchange(props.getEvents().getOutboundExchange(), true, false);
        Queue inboundQueue = QueueBuilder.durable(props.getEvents().getInboundQueue())
                .deadLetterExchange(props.getEvents().getInboundExchange() + ".dlx")
                .build();
        TopicExchange dlx = new TopicExchange(props.getEvents().getInboundExchange() + ".dlx", true, false);
        Queue dlq = QueueBuilder.durable(props.getEvents().getInboundQueue() + ".dlq").build();
        Binding binding = BindingBuilder.bind(inboundQueue).to(inbound).with("his.#");
        Binding dlqBinding = BindingBuilder.bind(dlq).to(dlx).with("#");
        return new Declarables(inbound, outbound, inboundQueue, dlx, dlq, binding, dlqBinding);
    }
}
