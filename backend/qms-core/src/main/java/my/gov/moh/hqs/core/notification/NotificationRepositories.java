package my.gov.moh.hqs.core.notification;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public final class NotificationRepositories {

    private NotificationRepositories() {
    }

    public interface PushSubscriptions extends JpaRepository<PushSubscription, UUID> {
        Optional<PushSubscription> findByEndpoint(String endpoint);
        List<PushSubscription> findByVisitIdOrderByCreatedAtAsc(UUID visitId);
        long countByVisitId(UUID visitId);
    }

    public interface Logs extends JpaRepository<NotificationLog, UUID> {
        List<NotificationLog> findByVisitIdOrderByCreatedAtDesc(UUID visitId, Pageable page);
        List<NotificationLog> findByCreatedAtGreaterThanEqualOrderByCreatedAtDesc(Instant since, Pageable page);
    }
}
