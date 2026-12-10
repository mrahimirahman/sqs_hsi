package my.gov.moh.hqs.core.shared.outbox;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * In-process fan-out of published outbox events to SSE subscribers. A single-node skeleton needs no Redis
 * Pub/Sub; the display module swaps this for a Redis-backed implementation when the core scales out.
 */
@Component
public class OutboxFanout {

    private static final Logger log = LoggerFactory.getLogger(OutboxFanout.class);

    private final List<Consumer<OutboxEvent>> subscribers = new CopyOnWriteArrayList<>();

    public Runnable subscribe(Consumer<OutboxEvent> subscriber) {
        subscribers.add(subscriber);
        return () -> subscribers.remove(subscriber);
    }

    public void publish(OutboxEvent event) {
        for (Consumer<OutboxEvent> s : subscribers) {
            try {
                s.accept(event);
            } catch (RuntimeException ex) {
                log.debug("subscriber failed for seq {}: {}", event.getSeq(), ex.getMessage());
            }
        }
    }

    public int subscriberCount() {
        return subscribers.size();
    }
}
