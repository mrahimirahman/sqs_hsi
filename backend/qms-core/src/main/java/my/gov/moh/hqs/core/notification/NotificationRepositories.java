package my.gov.moh.hqs.core.notification;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.time.LocalDate;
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
        List<PushSubscription> findByCompanionTokenId(UUID companionTokenId);
    }

    public interface Logs extends JpaRepository<NotificationLog, UUID> {
        List<NotificationLog> findByVisitIdOrderByCreatedAtDesc(UUID visitId, Pageable page);
        List<NotificationLog> findByCreatedAtGreaterThanEqualOrderByCreatedAtDesc(Instant since, Pageable page);
        List<NotificationLog> findByReminderIdInOrderByCreatedAtAsc(java.util.Collection<UUID> reminderIds);
    }

    public interface PatientPushSubscriptions extends JpaRepository<PatientPushSubscription, UUID> {
        Optional<PatientPushSubscription> findByPatientIdAndEndpoint(UUID patientId, String endpoint);
        List<PatientPushSubscription> findByPatientIdOrderByCreatedAtAsc(UUID patientId);
        long countByPatientId(UUID patientId);

        /** Retention: neither used nor registered since {@code before}. */
        @org.springframework.data.jpa.repository.Modifying
        @org.springframework.data.jpa.repository.Query("delete from PatientPushSubscription s where coalesce(s.lastUsedAt, s.createdAt) < :before")
        int purgeUnusedSince(@org.springframework.data.repository.query.Param("before") Instant before);
    }

    public interface Reminders extends JpaRepository<ReminderSent, UUID> {
        boolean existsByPatientIdAndServiceDateAndKind(UUID patientId, LocalDate serviceDate, String kind);
        List<ReminderSent> findByFacilityCodeAndServiceDateOrderByScheduledAtAsc(String facilityCode, LocalDate serviceDate);
    }
}
