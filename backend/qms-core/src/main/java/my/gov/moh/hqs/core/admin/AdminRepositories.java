package my.gov.moh.hqs.core.admin;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Public repositories of the admin module; other modules read configuration through them. */
public final class AdminRepositories {

    private AdminRepositories() {
    }

    public interface Facilities extends JpaRepository<Facility, String> {
    }

    public interface Stations extends JpaRepository<Station, String> {
        List<Station> findByFacilityCodeOrderBySortOrderAsc(String facilityCode);
        Optional<Station> findFirstByFacilityCodeAndHisCode(String facilityCode, String hisCode);
        List<Station> findByFacilityCodeAndType(String facilityCode, Station.Type type);
    }

    public interface ServicePoints extends JpaRepository<ServicePoint, String> {
        /** The room or counter row, locked for this transaction (call-next: one patient per room at a time). */
        @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
        @org.springframework.data.jpa.repository.Query("select sp from ServicePoint sp where sp.id = :id")
        java.util.Optional<ServicePoint> lockById(@org.springframework.data.repository.query.Param("id") String id);

        List<ServicePoint> findByStationIdOrderBySortOrderAsc(String stationId);
        List<ServicePoint> findByStationIdAndStatus(String stationId, ServicePoint.Status status);
        long countByStationIdAndStatus(String stationId, ServicePoint.Status status);
    }

    public interface PriorityCategories extends JpaRepository<PriorityCategory, PriorityCategory.Key> {
        List<PriorityCategory> findByKeyFacilityCodeAndActiveTrue(String facilityCode);
        List<PriorityCategory> findByKeyFacilityCode(String facilityCode);
    }

    public interface IssuingLocations extends JpaRepository<IssuingLocation, IssuingLocation.Key> {
        List<IssuingLocation> findByKeyFacilityCode(String facilityCode);
    }

    public interface TicketSeriesRepo extends JpaRepository<TicketSeries, TicketSeries.Key> {
        List<TicketSeries> findByKeyFacilityCodeOrderBySortOrderAsc(String facilityCode);
    }

    public interface TicketSeriesRules extends JpaRepository<TicketSeriesRule, UUID> {
        List<TicketSeriesRule> findByFacilityCodeAndLocationCode(String facilityCode, String locationCode);
        List<TicketSeriesRule> findByFacilityCodeOrderByLocationCodeAscRankAsc(String facilityCode);
        long countByFacilityCodeAndSeriesCode(String facilityCode, String seriesCode);
    }

    public interface SequencingRules extends JpaRepository<SequencingRule, UUID> {
        List<SequencingRule> findByFacilityCodeAndActiveTrueOrderByPriorityAsc(String facilityCode);
        List<SequencingRule> findByFacilityCodeOrderByPriorityAsc(String facilityCode);
    }

    public interface Devices extends JpaRepository<Device, String> {
        Optional<Device> findByApiKeyHash(String apiKeyHash);
    }
}
