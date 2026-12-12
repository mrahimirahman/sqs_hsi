package my.gov.moh.hqs.core.visit;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Public repositories of the visit module. */
public final class VisitRepositories {

    private VisitRepositories() {
    }

    public interface Patients extends JpaRepository<Patient, UUID> {
        Optional<Patient> findByFacilityCodeAndMrn(String facilityCode, String mrn);
        Optional<Patient> findByFacilityCodeAndIcHash(String facilityCode, String icHash);
    }

    public interface Appointments extends JpaRepository<Appointment, UUID> {
        Optional<Appointment> findByHisApptId(String hisApptId);
        List<Appointment> findByPatientIdAndServiceDateOrderByScheduledAtAsc(UUID patientId, LocalDate serviceDate);
        List<Appointment> findByPatientIdAndServiceDateGreaterThanEqualOrderByScheduledAtAsc(UUID patientId, LocalDate from);
        /** The day-before reminder job (docs/spec/07 §3): open appointments of one service date, earliest first. */
        List<Appointment> findByServiceDateAndStatusInOrderByScheduledAtAsc(LocalDate serviceDate, java.util.Collection<Appointment.Status> statuses);
    }

    public interface HisOrders extends JpaRepository<HisOrder, UUID> {
        Optional<HisOrder> findByHisOrderId(String hisOrderId);
        List<HisOrder> findByPatientIdAndServiceDateAndStatus(UUID patientId, LocalDate serviceDate, String status);
    }

    public interface Visits extends JpaRepository<Visit, UUID> {
        @Query("select v from Visit v where v.patientId = :patientId and v.facilityCode = :facility and v.serviceDate = :date and v.status in ('PLANNED','CHECKED_IN','IN_PROGRESS')")
        Optional<Visit> findOpen(@Param("patientId") UUID patientId, @Param("facility") String facility, @Param("date") LocalDate date);

        @Query("select v from Visit v where v.facilityCode = :facility and v.serviceDate = :date and v.status in ('CHECKED_IN','IN_PROGRESS')")
        List<Visit> findActiveOn(@Param("facility") String facility, @Param("date") LocalDate date);

        long countByFacilityCodeAndServiceDateAndStatusIn(String facility, LocalDate date, List<Visit.Status> statuses);

        List<Visit> findByFacilityCodeAndServiceDateAndStatus(String facility, LocalDate date, Visit.Status status);

        /** Family group members in registration order (REQ-62). */
        List<Visit> findByGroupIdOrderByCreatedAtAsc(UUID groupId);

        int countByGroupId(UUID groupId);
    }

    /** Family groups (REQ-62, V17). */
    public interface VisitGroups extends JpaRepository<VisitGroup, UUID> {
    }

    public interface JourneySteps extends JpaRepository<JourneyStep, UUID> {
        List<JourneyStep> findByVisitIdOrderBySeqAsc(UUID visitId);
        Optional<JourneyStep> findByVisitIdAndStationId(UUID visitId, String stationId);
    }

    public interface Feedbacks extends JpaRepository<Feedback, UUID> {
    }

    public interface PatientTokens extends JpaRepository<PatientToken, String> {
        List<PatientToken> findByVisitId(UUID visitId);

        List<PatientToken> findByVisitIdAndScopeOrderByCreatedAtAsc(UUID visitId, PatientToken.Scope scope);
    }
}
