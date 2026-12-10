package my.gov.moh.hqs.core.shared.audit;

import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;

/** Writes an audit row inside the caller's transaction (INV-10). */
@Service
public class AuditService {

    public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {
    }

    private final AuditLogRepository repository;
    private final Clock clock;

    public AuditService(AuditLogRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(Actor actor, String action, String targetType, String targetId, Map<String, Object> before, Map<String, Object> after) {
        repository.save(new AuditLog(Instant.now(clock), actor.type().name(), actor.id(), actor.actingUser(), actor.actingLocation(),
                action, targetType, targetId, before, after, actor.requestId()));
    }
}
