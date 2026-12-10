package my.gov.moh.hqs.core.shared.outbox;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface OutboxEventRepository extends JpaRepository<OutboxEvent, Long> {

    @Query("select e from OutboxEvent e where e.publishedAt is null order by e.seq asc limit 500")
    List<OutboxEvent> findUnpublished();

    /** Replay for SSE reconnects: every event after {@code afterSeq} that concerns the station. */
    @Query("select e from OutboxEvent e where e.seq > :afterSeq and e.stationId = :stationId and e.createdAt > :since order by e.seq asc")
    List<OutboxEvent> replayForStation(@Param("stationId") String stationId, @Param("afterSeq") long afterSeq, @Param("since") Instant since);

    @Query("select e from OutboxEvent e where e.seq > :afterSeq and e.stationId in :stationIds and e.createdAt > :since order by e.seq asc")
    List<OutboxEvent> replayForStations(@Param("stationIds") List<String> stationIds, @Param("afterSeq") long afterSeq, @Param("since") Instant since);

    @Query("select e from OutboxEvent e where e.seq > :afterSeq and e.visitId = :visitId and e.createdAt > :since order by e.seq asc")
    List<OutboxEvent> replayForVisit(@Param("visitId") UUID visitId, @Param("afterSeq") long afterSeq, @Param("since") Instant since);

    @Query("select e from OutboxEvent e where e.seq > :afterSeq and e.servicePointId = :servicePointId and e.createdAt > :since order by e.seq asc")
    List<OutboxEvent> replayForServicePoint(@Param("servicePointId") String servicePointId, @Param("afterSeq") long afterSeq, @Param("since") Instant since);

    @Query("select coalesce(max(e.seq), 0) from OutboxEvent e")
    long latestSeq();
}
