package my.gov.moh.hqs.core.notification;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Facility;
import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.DomainEvent;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * The day-before appointment reminder (docs/spec/07 §3 REMINDER_1D, V12). Once a day, at or after
 * {@code REMINDER_HOUR} and outside {@code QUIET_HOURS} (facility time), every patient with an open appointment
 * (SCHEDULED or CONFIRMED, visit still PLANNED) tomorrow gets one reminder: a {@code reminder_sent} row, which is the
 * idempotency key (one per patient and date), and an outbox message {@code qms.notify.appointment_reminder} for the
 * notification-worker. The message carries the clinic, the time and a check-in link only, never a name, MRN or phone
 * (docs/spec/08 §6). The job ticks every {@code reminder-tick-sec} so appointments that arrive later in the day, or a
 * node that was down at REMINDER_HOUR, are still covered; API-A23 runs it on demand for a date.
 */
@Service
public class ReminderService {

    private static final Logger log = LoggerFactory.getLogger(ReminderService.class);
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");
    private static final EnumSet<Appointment.Status> REMINDABLE = EnumSet.of(Appointment.Status.SCHEDULED, Appointment.Status.CONFIRMED);

    private final VisitRepositories.Appointments appointments;
    private final VisitRepositories.Visits visits;
    private final AdminRepositories.Facilities facilities;
    private final AdminRepositories.Stations stations;
    private final AdminRepositories.IssuingLocations locations;
    private final NotificationRepositories.Reminders reminders;
    private final NotificationRepositories.PatientPushSubscriptions patientSubscriptions;
    private final OutboxPublisher outbox;
    private final AuditService audit;
    private final HqsProperties props;
    private final Clock clock;
    private final TransactionTemplate tx;
    private final my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks;

    public ReminderService(VisitRepositories.Appointments appointments, VisitRepositories.Visits visits, AdminRepositories.Facilities facilities,
                           AdminRepositories.Stations stations, AdminRepositories.IssuingLocations locations, NotificationRepositories.Reminders reminders,
                           NotificationRepositories.PatientPushSubscriptions patientSubscriptions, OutboxPublisher outbox, AuditService audit,
                           HqsProperties props, Clock clock, PlatformTransactionManager txManager,
                           my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks) {
        this.locks = locks;
        this.appointments = appointments;
        this.visits = visits;
        this.facilities = facilities;
        this.stations = stations;
        this.locations = locations;
        this.reminders = reminders;
        this.patientSubscriptions = patientSubscriptions;
        this.outbox = outbox;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
        // tick() calls into this bean, where a proxy-based @Transactional would not apply
        this.tx = new TransactionTemplate(txManager);
    }

    /** What one run did; counts only, the rows are listed by API-A23 GET. */
    public record RunResult(LocalDate serviceDate, int patients, int sent, int alreadySent, int notPlanned, List<UUID> reminderIds) {
    }

    // ---- schedule ----------------------------------------------------------------------------------------------------

    /** True inside {@code QUIET_HOURS} (the window may wrap midnight, e.g. 22:00–07:00). */
    public static boolean inQuietHours(LocalTime t, LocalTime start, LocalTime end) {
        if (start.equals(end)) {
            return false;
        }
        return start.isAfter(end) ? !t.isBefore(start) || t.isBefore(end) : !t.isBefore(start) && t.isBefore(end);
    }

    /** The scheduled job is due at or after {@code REMINDER_HOUR} and outside {@code QUIET_HOURS}; reminders due in quiet hours wait. */
    public static boolean isDue(LocalTime t, LocalTime reminderHour, LocalTime quietStart, LocalTime quietEnd) {
        return !t.isBefore(reminderHour) && !inQuietHours(t, quietStart, quietEnd);
    }

    @Scheduled(fixedDelayString = "PT${hqs.notifications.reminder-tick-sec:600}S", initialDelayString = "PT${hqs.notifications.reminder-tick-sec:600}S")
    public void tick() {
        try {
            HqsProperties.Notifications n = props.getNotifications();
            ZonedDateTime now = ZonedDateTime.now(clock.withZone(props.zone()));
            if (!isDue(now.toLocalTime(), n.getReminderHour(), n.getQuietHoursStart(), n.getQuietHoursEnd()) || !enabled()) {
                return;
            }
            LocalDate tomorrow = now.toLocalDate().plusDays(1);
            RunResult r = tx.execute(status -> run(tomorrow, ReminderSent.Trigger.SCHEDULE));
            if (r != null && r.sent() > 0) {
                log.info("appointment reminders for {}: {} sent, {} already sent", r.serviceDate(), r.sent(), r.alreadySent());
            }
            tx.executeWithoutResult(status -> purgeUnused());
        } catch (RuntimeException e) {
            log.warn("appointment reminder tick failed: {}", e.getMessage());
        }
    }

    @Transactional
    public RunResult runScheduled(LocalDate serviceDate) {
        return run(serviceDate, ReminderSent.Trigger.SCHEDULE);
    }

    /** Retention of patient-level subscriptions (default 180 days without use; docs/spec/08 §7 to confirm). */
    @Transactional
    public int purgeUnused() {
        Instant before = Instant.now(clock).minus(props.getNotifications().getSubscriptionRetentionDays(), ChronoUnit.DAYS);
        return patientSubscriptions.purgeUnusedSince(before);
    }

    // ---- API-A23 -------------------------------------------------------------------------------------------------------

    /**
     * API-A23: run the job for a date (default tomorrow) now. ADMIN; audited {@code notification.reminders.run}. Refused
     * in quiet hours unless {@code ignoreQuietHours}, for a past date, and while the facility switch is off.
     */
    @Transactional
    public RunResult runNow(LocalDate serviceDate, boolean ignoreQuietHours, Actor actor) {
        if (actor == null || !actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("Running the reminders needs the ADMIN role");
        }
        ZonedDateTime now = ZonedDateTime.now(clock.withZone(props.zone()));
        LocalDate date = serviceDate == null ? now.toLocalDate().plusDays(1) : serviceDate;
        if (date.isBefore(now.toLocalDate())) {
            throw ApiException.validation("date must be today or later");
        }
        if (!enabled()) {
            throw ApiException.conflict("REMINDERS_DISABLED", "Appointment reminders are switched off for this facility");
        }
        HqsProperties.Notifications n = props.getNotifications();
        if (!ignoreQuietHours && inQuietHours(now.toLocalTime(), n.getQuietHoursStart(), n.getQuietHoursEnd())) {
            throw ApiException.conflict("QUIET_HOURS", "No reminders are sent between " + HH_MM.format(n.getQuietHoursStart()) + " and "
                    + HH_MM.format(n.getQuietHoursEnd()));
        }
        RunResult r = run(date, ReminderSent.Trigger.ADMIN);
        audit.record(actor, "notification.reminders.run", "reminder_run", date.toString(), null,
                Map.of("service_date", date.toString(), "patients", r.patients(), "sent", r.sent(), "already_sent", r.alreadySent(),
                        "not_planned", r.notPlanned()));
        return r;
    }

    @Transactional(readOnly = true)
    public List<ReminderSent> sentOn(LocalDate serviceDate) {
        return reminders.findByFacilityCodeAndServiceDateOrderByScheduledAtAsc(props.getFacility(), serviceDate);
    }

    // ---- the run -------------------------------------------------------------------------------------------------------

    private boolean enabled() {
        return facilities.findById(props.getFacility()).map(Facility::isRemindersEnabled).orElse(false);
    }

    private RunResult run(LocalDate date, ReminderSent.Trigger trigger) {
        // held until this run's transaction commits, so an overlapping run (admin "run now" during the tick, or a second
        // instance) sees the reminder_sent rows instead of colliding on unique(patient_id, service_date, kind)
        if (!locks.tryLock("reminders:" + props.getFacility() + ":" + date)) {
            if (trigger == ReminderSent.Trigger.ADMIN) {
                throw ApiException.conflict("REMINDER_RUN_BUSY", "A reminder run for " + date + " is in progress; try again in a minute");
            }
            log.info("appointment reminders for {} already running elsewhere; skipped", date);
            return new RunResult(date, 0, 0, 0, 0, List.of());
        }
        Facility facility = facilities.findById(props.getFacility()).orElseThrow(() -> ApiException.notFound("facility " + props.getFacility()));
        Map<UUID, List<Appointment>> byPatient = new LinkedHashMap<>();
        for (Appointment a : appointments.findByServiceDateAndStatusInOrderByScheduledAtAsc(date, REMINDABLE)) {
            Optional<Station> st = stations.findById(a.getStationId());
            if (st.isEmpty() || !props.getFacility().equals(st.get().getFacilityCode())) {
                continue;
            }
            byPatient.computeIfAbsent(a.getPatientId(), k -> new ArrayList<>()).add(a);
        }
        int sent = 0;
        int already = 0;
        int notPlanned = 0;
        List<UUID> ids = new ArrayList<>();
        Instant now = Instant.now(clock);
        for (Map.Entry<UUID, List<Appointment>> e : byPatient.entrySet()) {
            UUID patientId = e.getKey();
            if (reminders.existsByPatientIdAndServiceDateAndKind(patientId, date, ReminderSent.KIND)) {
                already++;
                continue;
            }
            Optional<Visit> visit = visits.findOpen(patientId, props.getFacility(), date);
            if (visit.isPresent() && visit.get().getStatus() != Visit.Status.PLANNED) {
                notPlanned++; // already checked in (a same-day run)
                continue;
            }
            Appointment first = e.getValue().get(0);
            Station station = stations.findById(first.getStationId()).orElseThrow();
            Link link = checkInLink(facility, station);
            int subs = (int) patientSubscriptions.countByPatientId(patientId);
            ReminderSent r = reminders.saveAndFlush(new ReminderSent(props.getFacility(), patientId, date, first.getId(), visit.map(Visit::getId).orElse(null),
                    station.getId(), first.getScheduledAt(), e.getValue().size(), link.locationCode(), link.kind(), subs, trigger, now));
            outbox.publish(DomainEvent.of(EventTypes.APPOINTMENT_REMINDER, "reminder", r.getId().toString(), payload(r, facility, station, link)));
            ids.add(r.getId());
            sent++;
        }
        return new RunResult(date, byPatient.size(), sent, already, notPlanned, ids);
    }

    record Link(String url, ReminderSent.LinkKind kind, String locationCode) {
    }

    /**
     * The phone self-check-in page with the poster code of the location where the patient registers for this clinic
     * (the station's issuing location, else the facility default), so the link works like scanning the poster (SCR-10,
     * docs/spec/13); without an active location, the patient app's landing page.
     */
    Link checkInLink(Facility facility, Station station) {
        String base = props.getPublicBaseUrl().replaceAll("/+$", "");
        String code = station.getLocationCode() != null && !station.getLocationCode().isBlank() ? station.getLocationCode() : facility.getDefaultLocation();
        if (code != null && !code.isBlank()) {
            Optional<IssuingLocation> loc = locations.findById(new IssuingLocation.Key(props.getFacility(), code));
            if (loc.isPresent() && loc.get().isActive()) {
                String poster = PosterCodes.code(props.getSecurity().derivationSecret(), props.getFacility(), loc.get().code());
                return new Link(base + "/daftar?lokasi=" + loc.get().code() + "&kod=" + poster, ReminderSent.LinkKind.DAFTAR, loc.get().code());
            }
        }
        return new Link(base + "/", ReminderSent.LinkKind.LANDING, null);
    }

    /** The message for the worker (docs/spec/07 §5 placeholders {date}, {time}, {station}, {count}, {link}, {facility}); no identity. */
    private Map<String, Object> payload(ReminderSent r, Facility facility, Station station, Link link) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("reminder_id", r.getId().toString());
        p.put("kind", ReminderSent.KIND);
        p.put("service_date", r.getServiceDate().toString());
        p.put("appointment_time", HH_MM.format(r.getScheduledAt().atZone(props.zone())));
        p.put("appointment_count", r.getAppointmentCount());
        p.put("station_id", station.getId());
        p.put("station_name", Map.of("ms", station.getNameBm(), "en", station.getNameEn()));
        p.put("facility_name", Map.of("ms", facility.getNameBm(), "en", facility.getNameEn()));
        p.put("link", link.url());
        p.put("link_kind", link.kind().name());
        p.put("subscriptions", r.getSubscriptions());
        return p;
    }
}
