package my.gov.moh.hqs.core.shared.outbox;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Moves committed outbox rows to their two audiences (ADR-0005), independently of each other:
 * <ul>
 *   <li><b>SSE</b> (TVs, doors, staff panels, trackers): every instance fans out the rows committed in the last
 *   {@link #FANOUT_WINDOW}, read from the database, whether or not RabbitMQ is reachable (spec/09 §3: the displays keep
 *   working when the broker is down). Each instance does this for itself, so an SSE client on any instance sees events
 *   committed on every instance.</li>
 *   <li><b>RabbitMQ</b> ({@code qms.events}): rows are claimed with {@code FOR UPDATE SKIP LOCKED}, so two instances
 *   never publish the same row, and marked published once the broker accepted them; on a failure the pass stops to
 *   keep the order and the next pass retries (at-least-once).</li>
 * </ul>
 * A commit only signals the single relay thread; no request thread waits for RabbitMQ or slow SSE clients.
 */
@Component
public class OutboxRelay {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);

    /** Rows created this recently are (re)considered for SSE fan-out; covers commit delays and the 1 s tick. */
    static final Duration FANOUT_WINDOW = Duration.ofSeconds(60);
    /** Remembered fanned-out seqs (bounded; older ones have left the window anyway). */
    private static final int FANNED_MAX = 20_000;

    private final OutboxEventRepository repository;
    private final RabbitTemplate rabbit;
    private final OutboxFanout fanout;
    private final HqsProperties props;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "outbox-relay");
        t.setDaemon(true);
        return t;
    });
    private final AtomicBoolean signalled = new AtomicBoolean();
    private final ReentrantLock lock = new ReentrantLock();
    private final Set<Long> fanned = new HashSet<>();
    private final Deque<Long> fannedOrder = new ArrayDeque<>();

    public OutboxRelay(OutboxEventRepository repository, RabbitTemplate rabbit, OutboxFanout fanout, HqsProperties props, Clock clock,
                       PlatformTransactionManager txManager) {
        this.repository = repository;
        this.rabbit = rabbit;
        this.fanout = fanout;
        this.props = props;
        this.clock = clock;
        // relay() runs on its own thread; each pass opens its own transaction (a proxy-based @Transactional would not apply)
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** After a commit: wake the relay thread (coalesced), never do the work on the request thread. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void afterCommit(OutboxPublisher.OutboxRecorded recorded) {
        signal();
    }

    @Scheduled(fixedDelayString = "PT1S", initialDelayString = "PT5S")
    public void tick() {
        signal();
    }

    void signal() {
        if (signalled.compareAndSet(false, true)) {
            worker.execute(() -> {
                signalled.set(false);
                relay();
            });
        }
    }

    /** One pass: SSE fan-out first (never blocked by the broker), then the RabbitMQ publish. Also used by tests. */
    public void relay() {
        lock.lock();
        try {
            fanOut();
            publish();
        } finally {
            lock.unlock();
        }
    }

    private void fanOut() {
        try {
            List<OutboxEvent> recent = tx.execute(s -> repository.findCreatedSince(Instant.now(clock).minus(FANOUT_WINDOW)));
            if (recent == null) {
                return;
            }
            for (OutboxEvent e : recent) {
                if (fanned.add(e.getSeq())) {
                    fannedOrder.addLast(e.getSeq());
                    if (fannedOrder.size() > FANNED_MAX) {
                        fanned.remove(fannedOrder.pollFirst());
                    }
                    fanout.publish(e);
                }
            }
        } catch (RuntimeException ex) {
            log.warn("outbox SSE fan-out failed: {}", ex.getMessage());
        }
    }

    private void publish() {
        try {
            tx.executeWithoutResult(status -> {
                for (OutboxEvent e : repository.claimUnpublished()) {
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
                    } catch (RuntimeException ex) {
                        log.warn("outbox publish failed at seq {} ({}): {}", e.getSeq(), e.getEventType(), ex.getMessage());
                        break; // keep the order; the next pass retries (consumers dedupe on the envelope id)
                    }
                }
            });
        } catch (RuntimeException ex) {
            log.warn("outbox publish pass failed: {}", ex.getMessage());
        }
    }
}
