package my.gov.moh.hqs.core.shared.outbox;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Publishes committed outbox rows to RabbitMQ ({@code qms.events}) and to in-process SSE subscribers through
 * {@link OutboxFanout}. Runs after each commit and on a short schedule so nothing is lost if a publish fails
 * (ADR-0005). Rows are marked published only after RabbitMQ accepted them; SSE fan-out is best effort.
 */
@Component
public class OutboxRelay {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);

    private final OutboxEventRepository repository;
    private final RabbitTemplate rabbit;
    private final OutboxFanout fanout;
    private final HqsProperties props;
    private final Clock clock;
    private final TransactionTemplate tx;

    public OutboxRelay(OutboxEventRepository repository, RabbitTemplate rabbit, OutboxFanout fanout, HqsProperties props, Clock clock,
                       PlatformTransactionManager txManager) {
        this.repository = repository;
        this.rabbit = rabbit;
        this.fanout = fanout;
        this.props = props;
        this.clock = clock;
        // relay() is invoked from this bean's own listener and scheduler, so a proxy-based @Transactional would never apply;
        // AFTER_COMMIT callbacks also cannot join the finished transaction. Each pass therefore opens its own transaction.
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void afterCommit(OutboxPublisher.OutboxRecorded recorded) {
        relay();
    }

    @Scheduled(fixedDelayString = "PT1S", initialDelayString = "PT5S")
    public void tick() {
        relay();
    }

    public synchronized void relay() {
        tx.executeWithoutResult(status -> {
            List<OutboxEvent> pending = repository.findUnpublished();
            for (OutboxEvent e : pending) {
                try {
                    Map<String, Object> message = Map.of(
                            "id", String.valueOf(e.getSeq()),
                            "type", e.getEventType(),
                            "schema_version", 1,
                            "occurred_at", e.getCreatedAt().toString(),
                            "facility", e.getFacilityCode(),
                            "aggregate", Map.of("type", e.getAggregateType(), "id", e.getAggregateId()),
                            "payload", e.getPayload());
                    rabbit.convertAndSend(props.getEvents().getOutboundExchange(), e.getEventType(), message);
                    e.markPublished(Instant.now(clock));
                    fanout.publish(e);
                } catch (RuntimeException ex) {
                    log.warn("outbox relay failed at seq {} ({}): {}", e.getSeq(), e.getEventType(), ex.getMessage());
                    break; // keep ordering; retry on the next tick (at-least-once: consumers dedupe on the envelope id)
                }
            }
        });
    }
}
