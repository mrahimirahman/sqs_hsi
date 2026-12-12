package my.gov.moh.hqs.core.queue;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public final class QueueRepositories {

    private QueueRepositories() {
    }

    public interface Entries extends JpaRepository<QueueEntry, UUID> {
        Optional<QueueEntry> findByStepId(UUID stepId);

        @Lock(LockModeType.PESSIMISTIC_WRITE)
        @Query("select e from QueueEntry e where e.stationId = :stationId and e.status = 'WAITING'")
        List<QueueEntry> lockWaiting(@Param("stationId") String stationId);

        @Query("select e from QueueEntry e where e.stationId = :stationId and e.status in ('WAITING','CALLED','SKIPPED','NO_SHOW','SERVING') order by e.joinedAt asc")
        List<QueueEntry> liveAtStation(@Param("stationId") String stationId);

        @Query("select e from QueueEntry e where e.visitId = :visitId and e.status in ('WAITING','CALLED','SKIPPED','NO_SHOW','SERVING') order by e.joinedAt asc")
        List<QueueEntry> liveForVisit(@Param("visitId") UUID visitId);

        List<QueueEntry> findByVisitIdOrderByJoinedAtAsc(UUID visitId);

        @Query("select count(e) from QueueEntry e where e.stationId = :stationId and e.status = 'WAITING'")
        int countWaiting(@Param("stationId") String stationId);

        @Query("select count(e) from QueueEntry e where e.stationId = :stationId and e.status in ('WAITING','CALLED') and e.presence = 'PHYSICAL'")
        int countPhysicalPresent(@Param("stationId") String stationId);

        @Query("select e from QueueEntry e where e.stationId = :stationId and e.status = 'DONE' and e.servedStart is not null and e.servedEnd is not null order by e.servedEnd desc limit :n")
        List<QueueEntry> recentlyServed(@Param("stationId") String stationId, @Param("n") int n);

        @Query("select e from QueueEntry e where e.stationId = :stationId and e.status in ('CALLED','SERVING') order by e.lastCalledAt desc")
        List<QueueEntry> calledAtStation(@Param("stationId") String stationId);

        @Query("select e from QueueEntry e where e.stationId in :stationIds and e.lastCalledAt > :since and e.status in ('CALLED','SERVING','DONE','SKIPPED','NO_SHOW') order by e.lastCalledAt desc limit 12")
        List<QueueEntry> recentCalls(@Param("stationIds") List<String> stationIds, @Param("since") Instant since);

        @Query("select e from QueueEntry e where e.servicePointId = :servicePointId and e.status in ('CALLED','SERVING') order by e.lastCalledAt desc limit 1")
        Optional<QueueEntry> currentAtServicePoint(@Param("servicePointId") String servicePointId);

        /** The entry this point finished most recently (REQ-62 "the room that saw one child takes the next"). */
        @Query("select e from QueueEntry e where e.servicePointId = :servicePointId and e.status = 'DONE' and e.servedEnd > :since order by e.servedEnd desc limit 1")
        Optional<QueueEntry> lastDoneAt(@Param("servicePointId") String servicePointId, @Param("since") Instant since);
    }

    public interface CallEvents extends JpaRepository<CallEvent, Long> {
        List<CallEvent> findByStationIdAndAtBetween(String stationId, Instant from, Instant to);
    }
}
