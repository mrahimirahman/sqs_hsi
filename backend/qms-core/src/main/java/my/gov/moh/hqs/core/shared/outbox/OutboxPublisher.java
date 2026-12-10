package my.gov.moh.hqs.core.shared.outbox;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;

/**
 * Records a {@link DomainEvent} in the outbox inside the caller's transaction and republishes it as a Spring
 * application event so in-process listeners (journey advancement, projections) run in the same transaction.
 */
@Service
public class OutboxPublisher {

    private final OutboxEventRepository repository;
    private final ApplicationEventPublisher springEvents;
    private final HqsProperties props;
    private final Clock clock;

    public OutboxPublisher(OutboxEventRepository repository, ApplicationEventPublisher springEvents, HqsProperties props, Clock clock) {
        this.repository = repository;
        this.springEvents = springEvents;
        this.props = props;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public OutboxEvent publish(DomainEvent event) {
        OutboxEvent row = new OutboxEvent(props.getFacility(), event.type(), event.aggregateType(), event.aggregateId(),
                event.stationId(), event.servicePointId(), event.visitId(), event.payload(), Instant.now(clock));
        row = repository.saveAndFlush(row);
        springEvents.publishEvent(new OutboxRecorded(row.getSeq(), event));
        return row;
    }

    /** Published in-process right after the row is written; listeners run in the same transaction. */
    public record OutboxRecorded(long seq, DomainEvent event) {
    }
}
