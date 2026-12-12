package my.gov.moh.hqs.core.display;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxEvent;
import my.gov.moh.hqs.core.shared.outbox.OutboxEventRepository;
import my.gov.moh.hqs.core.shared.outbox.OutboxFanout;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.function.Predicate;

/**
 * Keeps the open SSE connections and pushes outbox events to the ones whose audience matches
 * (station, service point, visit). Replays missed events from the outbox on {@code Last-Event-ID} (INV-11)
 * and sends a heartbeat every 15 s.
 */
@Component
public class SseHub {

    private static final Logger log = LoggerFactory.getLogger(SseHub.class);
    private static final long TIMEOUT_MS = Duration.ofHours(6).toMillis();

    public enum Audience { STAFF, TV, DOOR, PATIENT }

    private record Subscription(SseEmitter emitter, Audience audience, Predicate<OutboxEvent> matches) {
    }

    private final Set<Subscription> subscriptions = new CopyOnWriteArraySet<>();
    private final OutboxEventRepository outbox;
    private final HqsProperties props;
    private final Clock clock;

    public SseHub(OutboxFanout fanout, OutboxEventRepository outbox, HqsProperties props, Clock clock) {
        this.outbox = outbox;
        this.props = props;
        this.clock = clock;
        fanout.subscribe(this::dispatch);
    }

    public SseEmitter forStation(String stationId, Audience audience, Long lastEventId) {
        Predicate<OutboxEvent> match = e -> stationId.equals(e.getStationId()) && allowed(audience, e.getEventType());
        return open(audience, match, lastEventId, () -> outbox.replayForStation(stationId, lastEventId, since()));
    }

    public SseEmitter forStations(List<String> stationIds, Audience audience, Long lastEventId) {
        Predicate<OutboxEvent> match = e -> e.getStationId() != null && stationIds.contains(e.getStationId()) && allowed(audience, e.getEventType());
        return open(audience, match, lastEventId, () -> outbox.replayForStations(stationIds, lastEventId, since()));
    }

    public SseEmitter forServicePoint(String servicePointId, Long lastEventId) {
        Predicate<OutboxEvent> match = e -> servicePointId.equals(e.getServicePointId()) && allowed(Audience.DOOR, e.getEventType());
        return open(Audience.DOOR, match, lastEventId, () -> outbox.replayForServicePoint(servicePointId, lastEventId, since()));
    }

    public SseEmitter forVisit(UUID visitId, Long lastEventId) {
        Predicate<OutboxEvent> match = e -> visitId.equals(e.getVisitId()) && allowed(Audience.PATIENT, e.getEventType());
        return open(Audience.PATIENT, match, lastEventId, () -> outbox.replayForVisit(visitId, lastEventId, since()));
    }

    private interface Replay {
        List<OutboxEvent> load();
    }

    private SseEmitter open(Audience audience, Predicate<OutboxEvent> match, Long lastEventId, Replay replay) {
        SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
        Subscription sub = new Subscription(emitter, audience, match);
        Runnable remove = () -> subscriptions.remove(sub);
        emitter.onCompletion(remove);
        emitter.onTimeout(remove);
        emitter.onError(t -> remove.run());
        subscriptions.add(sub);
        try {
            // flush the headers at once so clients (and proxies) see the stream open before the first event or heartbeat
            emitter.send(SseEmitter.event().comment("connected").reconnectTime(3000));
        } catch (IOException ex) {
            remove.run();
            return emitter;
        }
        if (lastEventId != null) {
            for (OutboxEvent e : replay.load()) {
                if (match.test(e)) {
                    send(sub, e);
                }
            }
        }
        return emitter;
    }

    private Instant since() {
        return Instant.now(clock).minus(Duration.ofHours(props.getEvents().getSseRetentionHours()));
    }

    /** Which event types each audience receives (docs/spec/04 §6). Public displays never get patient fields. */
    static boolean allowed(Audience audience, String type) {
        return switch (audience) {
            case STAFF -> Set.of(EventTypes.QUEUE_SNAPSHOT, EventTypes.QUEUE_UPDATED, EventTypes.ENTRY_CALLED, EventTypes.ENTRY_RECALLED, EventTypes.ENTRY_ARRIVED,
                    EventTypes.ENTRY_SERVING, EventTypes.ENTRY_DONE, EventTypes.ENTRY_NO_SHOW, EventTypes.ENTRY_SKIPPED,
                    EventTypes.STATION_STATUS, EventTypes.PHARMACY_STAGE, EventTypes.SERVICE_POINT_PAUSED, EventTypes.SERVICE_POINT_RESUMED,
                    EventTypes.STATION_ALERT_RAISED, EventTypes.STATION_ALERT_CLEARED, EventTypes.LAB_STAGE).contains(type);
            case TV -> Set.of(EventTypes.QUEUE_UPDATED, EventTypes.ENTRY_CALLED, EventTypes.ENTRY_RECALLED, EventTypes.ENTRY_NO_SHOW,
                    EventTypes.DISPLAY_ANNOUNCE, EventTypes.STATION_STATUS).contains(type);
            case DOOR -> Set.of(EventTypes.ENTRY_CALLED, EventTypes.ENTRY_RECALLED, EventTypes.ENTRY_SERVING, EventTypes.ENTRY_DONE,
                    EventTypes.DISPLAY_ANNOUNCE, EventTypes.SERVICE_POINT_PAUSED, EventTypes.SERVICE_POINT_RESUMED).contains(type);
            case PATIENT -> Set.of(EventTypes.TRACKER_POSITION, EventTypes.TRACKER_CALLED, EventTypes.TRACKER_DONE).contains(type);
        };
    }

    private void dispatch(OutboxEvent e) {
        for (Subscription s : subscriptions) {
            if (s.matches().test(e)) {
                send(s, e);
            }
        }
    }

    private void send(Subscription s, OutboxEvent e) {
        try {
            Map<String, Object> data = new HashMap<>(e.getPayload());
            if (s.audience() == Audience.TV || s.audience() == Audience.DOOR) {
                data.remove("entry_id");
                data.remove("patient");
            }
            s.emitter().send(SseEmitter.event().id(String.valueOf(e.getSeq())).name(e.getEventType()).data(data));
        } catch (IOException | IllegalStateException ex) {
            subscriptions.remove(s);
        }
    }

    @Scheduled(fixedRateString = "PT15S")
    public void heartbeat() {
        Map<String, Object> data = Map.of("at", Instant.now(clock).toString());
        for (Subscription s : subscriptions) {
            try {
                s.emitter().send(SseEmitter.event().name(EventTypes.HEARTBEAT).data(data));
            } catch (IOException | IllegalStateException ex) {
                subscriptions.remove(s);
            }
        }
    }

    public int openConnections() {
        return subscriptions.size();
    }
}
