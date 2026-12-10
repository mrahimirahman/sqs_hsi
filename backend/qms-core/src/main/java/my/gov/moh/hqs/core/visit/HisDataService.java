package my.gov.moh.hqs.core.visit;

import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.FieldCrypto;
import my.gov.moh.hqs.core.shared.security.Hashing;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.Set;

/**
 * Applies canonical HIS events (MSG-01..08) as idempotent upserts (docs/spec/05 §5, EC-05).
 * Called by the integration module; never by HTTP directly.
 */
@Service
public class HisDataService {

    private static final Logger log = LoggerFactory.getLogger(HisDataService.class);

    private final VisitRepositories.Patients patients;
    private final VisitRepositories.Appointments appointments;
    private final VisitRepositories.HisOrders orders;
    private final VisitRepositories.Visits visits;
    private final StationService stations;
    private final FieldCrypto crypto;
    private final HqsProperties props;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public HisDataService(VisitRepositories.Patients patients, VisitRepositories.Appointments appointments, VisitRepositories.HisOrders orders,
                          VisitRepositories.Visits visits, StationService stations, FieldCrypto crypto, HqsProperties props,
                          ApplicationEventPublisher events, Clock clock) {
        this.patients = patients;
        this.appointments = appointments;
        this.orders = orders;
        this.visits = visits;
        this.stations = stations;
        this.crypto = crypto;
        this.props = props;
        this.events = events;
        this.clock = clock;
    }

    /** MSG-01 patient fields; {@code nationality} is the HIS nation_code (MYS for citizens), {@code flags} e.g. OKU, PENSIONER. */
    public record PatientData(String mrn, String ic, String name, LocalDate dob, String sex, String phone, Set<String> flags, String nationality) {
        public PatientData(String mrn, String ic, String name, LocalDate dob, String sex, String phone, Set<String> flags) {
            this(mrn, ic, name, dob, sex, phone, flags, null);
        }
    }

    @Transactional
    public Patient upsertPatient(PatientData d, String sourceMessageId, Instant occurredAt) {
        Instant now = Instant.now(clock);
        Patient p = patients.findByFacilityCodeAndMrn(props.getFacility(), d.mrn())
                .orElseGet(() -> new Patient(props.getFacility(), d.mrn(), now));
        p.update(d.ic() == null ? p.getIcHash() : Hashing.icHash(props.getFacility(), d.ic()),
                d.name() == null ? p.getNameEnc() : crypto.encrypt(d.name()),
                d.dob() == null ? p.getDob() : d.dob(),
                d.sex() == null ? p.getSex() : d.sex(),
                d.phone() == null ? p.getPhoneEnc() : crypto.encrypt(d.phone()),
                d.flags() == null ? p.flags() : d.flags(),
                sourceMessageId, now);
        p.setNationality(d.nationality());
        return patients.save(p);
    }

    /** MSG-02. Creates the patient stub if unknown; keeps a PLANNED visit for the service date (docs/spec/01 §3.1). */
    @Transactional
    public Appointment upsertAppointment(String hisApptId, String mrn, String stationHisCode, Instant scheduledAt, String status,
                                         String sourceMessageId, Instant occurredAt) {
        Instant now = Instant.now(clock);
        Patient p = patients.findByFacilityCodeAndMrn(props.getFacility(), mrn)
                .orElseGet(() -> patients.save(new Patient(props.getFacility(), mrn, now)));
        Station station = stations.stationByHisCode(stationHisCode);
        LocalDate serviceDate = scheduledAt.atZone(props.zone()).toLocalDate();
        Optional<Appointment> existing = appointments.findByHisApptId(hisApptId);
        Appointment a;
        if (existing.isPresent()) {
            a = existing.get();
            if (a.isOlderSource(occurredAt)) {
                log.info("ignoring older appointment event {} for {}", sourceMessageId, hisApptId);
                return a;
            }
            a.reschedule(station.getId(), scheduledAt, serviceDate, sourceMessageId, occurredAt, now);
        } else {
            a = new Appointment(hisApptId, p.getId(), station.getId(), scheduledAt, serviceDate, now);
            a.setSource(sourceMessageId, occurredAt);
            a = appointments.save(a);
        }
        if ("CONFIRMED".equalsIgnoreCase(status)) {
            a.confirm(now);
        }
        Optional<Visit> open = visits.findOpen(p.getId(), props.getFacility(), serviceDate);
        if (open.isEmpty()) {
            visits.save(Visit.planned(p.getId(), props.getFacility(), serviceDate, now));
        } else if (open.get().getStatus() != Visit.Status.PLANNED) {
            events.publishEvent(new VisitEvents.AppointmentAddedToday(a.getId(), p.getId()));
        }
        return a;
    }

    /** MSG-03. */
    @Transactional
    public void cancelAppointment(String hisApptId, String sourceMessageId, Instant occurredAt) {
        appointments.findByHisApptId(hisApptId).ifPresent(a -> {
            if (!a.isOlderSource(occurredAt)) {
                a.cancel(sourceMessageId, Instant.now(clock));
            }
        });
    }

    /** MSG-04, MSG-06, MSG-07. */
    @Transactional
    public HisOrder upsertOrder(String hisOrderId, String mrn, HisOrder.Kind kind, String stationHisCode, int itemsCount,
                                Instant issuedAt, String sourceMessageId, Instant occurredAt) {
        Instant now = Instant.now(clock);
        Patient p = patients.findByFacilityCodeAndMrn(props.getFacility(), mrn)
                .orElseGet(() -> patients.save(new Patient(props.getFacility(), mrn, now)));
        String stationId = null;
        if (stationHisCode != null) {
            stationId = stations.stationByHisCode(stationHisCode).getId();
        } else {
            Station.Type type = switch (kind) {
                case LAB -> Station.Type.LAB;
                case PRESCRIPTION -> Station.Type.PHARMACY;
                case CHARGE -> Station.Type.BILLING;
            };
            stationId = stations.stations().stream().filter(s -> s.getType() == type).map(Station::getId).findFirst().orElse(null);
        }
        LocalDate serviceDate = issuedAt.atZone(props.zone()).toLocalDate();
        Optional<HisOrder> existing = orders.findByHisOrderId(hisOrderId);
        HisOrder o;
        if (existing.isPresent()) {
            o = existing.get();
            o.merge(itemsCount, sourceMessageId, occurredAt);
        } else {
            o = orders.save(new HisOrder(hisOrderId, p.getId(), kind, stationId, itemsCount, issuedAt, serviceDate, sourceMessageId, occurredAt));
        }
        events.publishEvent(new VisitEvents.HisOrderReceived(o.getId(), p.getId(), kind));
        return o;
    }

    /** MSG-05, MSG-08. */
    @Transactional
    public void cancelOrder(String hisOrderId) {
        orders.findByHisOrderId(hisOrderId).ifPresent(o -> {
            o.cancel();
            events.publishEvent(new VisitEvents.HisOrderCancelled(o.getId(), o.getPatientId(), o.getKind()));
        });
    }

    @Transactional(readOnly = true)
    public Optional<Patient> findByMrn(String mrn) {
        return patients.findByFacilityCodeAndMrn(props.getFacility(), mrn);
    }

    @Transactional(readOnly = true)
    public Optional<Patient> findByIc(String ic) {
        return patients.findByFacilityCodeAndIcHash(props.getFacility(), Hashing.icHash(props.getFacility(), ic));
    }

    public PatientRef ref(Patient p, LocalDate on) {
        String name = crypto.decrypt(p.getNameEnc());
        return new PatientRef(name, Patient.mask(name), p.ageOn(on), p.getSex(), p.getMrn());
    }

    public String phone(Patient p) {
        return crypto.decrypt(p.getPhoneEnc());
    }
}
