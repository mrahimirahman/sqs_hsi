package my.gov.moh.hqs.core.visit;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Lab order details (V16) with their HIS order; read by the journey engine and the lab module. */
public interface LabOrders extends JpaRepository<LabOrder, UUID> {

    /** Active lab orders of a patient on a day, oldest first. */
    @Query("select l from LabOrder l, HisOrder o where o.id = l.id and o.patientId = :patientId and o.serviceDate = :date and o.status = 'ACTIVE' order by o.issuedAt asc")
    List<LabOrder> activeFor(@Param("patientId") UUID patientId, @Param("date") LocalDate date);

    /** Active lab orders at a station on a day (the lab board's collected and result-ready columns). */
    @Query("select l from LabOrder l, HisOrder o where o.id = l.id and o.stationId = :stationId and o.serviceDate = :date and o.status = 'ACTIVE' order by o.issuedAt asc")
    List<LabOrder> activeAt(@Param("stationId") String stationId, @Param("date") LocalDate date);
}
