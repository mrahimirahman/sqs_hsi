package my.gov.moh.hqs.core.shared.outbox;

import java.util.Map;
import java.util.UUID;

/**
 * A domain event to be recorded in the outbox. {@code type} is an EV-/MSG- name from docs/spec/04 §6 and 05 §5;
 * the routing fields decide which SSE streams and message topics receive it.
 */
public record DomainEvent(
        String type,
        String aggregateType,
        String aggregateId,
        String stationId,
        String servicePointId,
        UUID visitId,
        Map<String, Object> payload) {

    public static DomainEvent of(String type, String aggregateType, String aggregateId, Map<String, Object> payload) {
        return new DomainEvent(type, aggregateType, aggregateId, null, null, null, payload);
    }

    public DomainEvent at(String stationId, String servicePointId, UUID visitId) {
        return new DomainEvent(type, aggregateType, aggregateId, stationId, servicePointId, visitId, payload);
    }
}
