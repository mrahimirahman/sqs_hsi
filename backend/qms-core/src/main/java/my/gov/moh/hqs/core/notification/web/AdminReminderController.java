package my.gov.moh.hqs.core.notification.web;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.notification.NotificationLog;
import my.gov.moh.hqs.core.notification.NotificationRepositories;
import my.gov.moh.hqs.core.notification.ReminderSent;
import my.gov.moh.hqs.core.notification.ReminderService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * API-A23: the day-before appointment reminders (docs/spec/07 §3, V12). Run the job for a date now (ADMIN, audited) and
 * list what was sent for a date with the delivery outcomes (ADMIN or MANAGEMENT). Rows carry the clinic and time,
 * never the patient's name, MRN or id.
 */
@RestController
@RequestMapping("/api/v1/admin/reminders")
public class AdminReminderController {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private final ReminderService reminders;
    private final NotificationRepositories.Logs logs;
    private final AdminRepositories.Stations stations;
    private final HqsProperties props;
    private final Clock clock;

    public AdminReminderController(ReminderService reminders, NotificationRepositories.Logs logs, AdminRepositories.Stations stations, HqsProperties props,
                                   Clock clock) {
        this.reminders = reminders;
        this.logs = logs;
        this.stations = stations;
        this.props = props;
        this.clock = clock;
    }

    public record RunView(LocalDate serviceDate, int patients, int sent, int alreadySent, int notPlanned, List<UUID> reminderIds) {
    }

    @PostMapping("/run")
    public RunView run(@RequestParam(value = "date", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                       @RequestParam(value = "ignore_quiet_hours", required = false, defaultValue = "false") boolean ignoreQuietHours, Actor actor) {
        ReminderService.RunResult r = reminders.runNow(date, ignoreQuietHours, actor);
        return new RunView(r.serviceDate(), r.patients(), r.sent(), r.alreadySent(), r.notPlanned(), r.reminderIds());
    }

    public record StationRef(String id, String nameMs, String nameEn) {
    }

    public record Outcome(String channel, String status, String detail, Instant at) {
    }

    public record ReminderRow(UUID id, LocalDate serviceDate, String appointmentTime, int appointmentCount, StationRef station, String locationCode,
                              String linkKind, int subscriptions, String triggeredBy, Instant createdAt, List<Outcome> outcomes) {
    }

    @GetMapping
    public List<ReminderRow> list(@RequestParam(value = "date", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date, Actor actor) {
        LocalDate d = date == null ? LocalDate.now(clock.withZone(props.zone())).plusDays(1) : date;
        List<ReminderSent> rows = reminders.sentOn(d);
        if (rows.isEmpty()) {
            return List.of();
        }
        Map<UUID, List<NotificationLog>> byReminder = logs.findByReminderIdInOrderByCreatedAtAsc(rows.stream().map(ReminderSent::getId).toList())
                .stream().collect(Collectors.groupingBy(NotificationLog::getReminderId));
        Map<String, Station> st = stations.findAllById(rows.stream().map(ReminderSent::getStationId).distinct().toList()).stream()
                .collect(Collectors.toMap(Station::getId, s -> s));
        return rows.stream().map(r -> {
            Station s = st.get(r.getStationId());
            return new ReminderRow(r.getId(), r.getServiceDate(), HH_MM.format(r.getScheduledAt().atZone(props.zone())), r.getAppointmentCount(),
                    new StationRef(r.getStationId(), s == null ? null : s.getNameBm(), s == null ? null : s.getNameEn()), r.getLocationCode(),
                    r.getLinkKind().name(), r.getSubscriptions(), r.getTriggeredBy().name(), r.getCreatedAt(),
                    byReminder.getOrDefault(r.getId(), List.of()).stream().map(l -> new Outcome(l.getChannel(), l.getStatus(), l.getDetail(), l.getCreatedAt())).toList());
        }).toList();
    }
}
