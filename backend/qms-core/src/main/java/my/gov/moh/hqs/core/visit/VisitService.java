package my.gov.moh.hqs.core.visit;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.PriorityCategory;
import my.gov.moh.hqs.core.admin.SeriesSelector;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.DomainEvent;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Check-in and the visit lifecycle (REQ-01, REQ-03, docs/spec/01 §3.1, docs/spec/03 §5). */
@Service
public class VisitService {

    private final VisitRepositories.Visits visits;
    private final VisitRepositories.Appointments appointments;
    private final VisitRepositories.JourneySteps steps;
    private final VisitRepositories.Patients patients;
    private final VisitRepositories.VisitGroups groups;
    private final HisDataService hisData;
    private final TokenService tokens;
    private final StationService stations;
    private final NumberingService numbering;
    private final OutboxPublisher outbox;
    private final AuditService audit;
    private final ApplicationEventPublisher events;
    private final HqsProperties props;
    private final Clock clock;

    public VisitService(VisitRepositories.Visits visits, VisitRepositories.Appointments appointments, VisitRepositories.JourneySteps steps,
                        VisitRepositories.Patients patients, VisitRepositories.VisitGroups groups, HisDataService hisData, TokenService tokens,
                        StationService stations, NumberingService numbering, OutboxPublisher outbox, AuditService audit, ApplicationEventPublisher events,
                        HqsProperties props, Clock clock) {
        this.groups = groups;
        this.visits = visits;
        this.appointments = appointments;
        this.steps = steps;
        this.patients = patients;
        this.hisData = hisData;
        this.tokens = tokens;
        this.stations = stations;
        this.numbering = numbering;
        this.outbox = outbox;
        this.audit = audit;
        this.events = events;
        this.props = props;
        this.clock = clock;
    }

    // ---- identify (API-D01) -------------------------------------------------------------------------------

    /**
     * What the kiosk shows before check-in: today's appointments, the derived category, the series the patient would get at
     * this location (or a redirect) and the categories the patient may declare (docs/spec/02 §8, REQ-38).
     */
    public record Identified(UUID patientId, PatientRef patient, List<Appointment> appointmentsToday, boolean eligible,
                             Instant opensAt, boolean alreadyCheckedIn, List<String> priorityFlags, String category,
                             SeriesSelector.Choice series, List<PriorityCategory> declarable) {
    }

    @Transactional(readOnly = true)
    public Identified identify(String mrn, String ic) {
        return identify(mrn, ic, null, Set.of());
    }

    @Transactional(readOnly = true)
    public Identified identify(String mrn, String ic, String locationCode, Set<String> declared) {
        Patient p = (mrn != null ? hisData.findByMrn(mrn) : hisData.findByIc(ic))
                .orElseThrow(() -> ApiException.notFound("patient"));
        LocalDate today = LocalDate.now(clock);
        List<Appointment> todays = appointments.findByPatientIdAndServiceDateOrderByScheduledAtAsc(p.getId(), today)
                .stream().filter(Appointment::isOpen).toList();
        Instant opensAt = opensAt(todays);
        Instant now = Instant.now(clock);
        boolean already = visits.findOpen(p.getId(), props.getFacility(), today).map(v -> v.getStatus() != Visit.Status.PLANNED).orElse(false);
        boolean eligible = !todays.isEmpty() && (opensAt == null || !now.isBefore(opensAt));
        String derived = deriveCategory(p, today, declared);
        // the kiosk shows the derived category (age-based ELDERLY too), not only the HIS flags
        List<String> flags = new ArrayList<>(p.flags());
        if (!"STANDARD".equals(derived) && !flags.contains(derived)) {
            flags.add(0, derived);
        }
        Station dept = todays.isEmpty() ? null : stations.station(todays.get(0).getStationId());
        SeriesSelector.Choice choice = numbering.choose(locationCode, derived, dept);
        return new Identified(p.getId(), hisData.ref(p, today), todays, eligible, opensAt, already, flags, derived, choice,
                numbering.declarableCategories());
    }

    // ---- check-in (API-D02, API-P02, API-S11) ------------------------------------------------------------

    public record CheckInCommand(UUID patientId, Visit.Channel channel, Visit.Presence presence, String language,
                                 boolean allowEarly, String walkInStationId, String priorityOverride, Actor actor,
                                 String locationCode, String seriesOverride, Set<String> declaredCategories,
                                 boolean selfPaid, String hisEncounterId, UUID groupOfVisitId) {
        public CheckInCommand(UUID patientId, Visit.Channel channel, Visit.Presence presence, String language,
                              boolean allowEarly, String walkInStationId, String priorityOverride, Actor actor) {
            this(patientId, channel, presence, language, allowEarly, walkInStationId, priorityOverride, actor, null, null, Set.of(), false, null, null);
        }

        /** Without a family group (REQ-62). */
        public CheckInCommand(UUID patientId, Visit.Channel channel, Visit.Presence presence, String language,
                              boolean allowEarly, String walkInStationId, String priorityOverride, Actor actor,
                              String locationCode, String seriesOverride, Set<String> declaredCategories,
                              boolean selfPaid, String hisEncounterId) {
            this(patientId, channel, presence, language, allowEarly, walkInStationId, priorityOverride, actor, locationCode, seriesOverride,
                    declaredCategories, selfPaid, hisEncounterId, null);
        }

        public CheckInCommand(UUID patientId, Visit.Channel channel, Visit.Presence presence, String language,
                              boolean allowEarly, String walkInStationId, String priorityOverride, Actor actor,
                              String locationCode, String seriesOverride, Set<String> declaredCategories) {
            this(patientId, channel, presence, language, allowEarly, walkInStationId, priorityOverride, actor, locationCode, seriesOverride,
                    declaredCategories, false, null, null);
        }
    }

    public record CheckInResult(Visit visit, List<JourneyStep> steps, String trackerToken, String trackerUrl, boolean existing) {
    }

    @Transactional
    public CheckInResult checkIn(CheckInCommand cmd) {
        Instant now = Instant.now(clock);
        LocalDate today = LocalDate.now(clock);
        Patient p = patients.findById(cmd.patientId()).orElseThrow(() -> ApiException.notFound("patient"));

        Optional<Visit> open = visits.findOpen(p.getId(), props.getFacility(), today);
        if (open.isPresent() && open.get().getStatus() != Visit.Status.PLANNED) {
            Visit v = open.get();
            String token = tokens.issueForVisit(v.getId(), today, cmd.channel().name());
            throw ApiException.conflict("ALREADY_CHECKED_IN", "A visit already exists today; ticket " + v.getTicketNo())
                    .with("tracker_token", token).with("ticket", v.getTicketNo());
        }

        List<Appointment> todays = appointments.findByPatientIdAndServiceDateOrderByScheduledAtAsc(p.getId(), today)
                .stream().filter(Appointment::isOpen).toList();
        boolean walkIn = cmd.walkInStationId() != null;
        if (todays.isEmpty() && !walkIn) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No appointment today; please go to the counter");
        }
        Instant opensAt = opensAt(todays);
        boolean counter = cmd.channel() == Visit.Channel.COUNTER;
        if (!walkIn && opensAt != null && now.isBefore(opensAt) && !cmd.allowEarly() && !counter) {
            throw new ApiException(HttpStatus.TOO_EARLY, "BEFORE_WINDOW", "Check-in opens later").with("opens_at", opensAt.toString());
        }

        String category = cmd.priorityOverride() != null ? cmd.priorityOverride() : deriveCategory(p, today, cmd.declaredCategories());
        // series at the issuing location (docs/spec/02 §8.2): kiosk → its location, counter → its station's location, else default
        String location = numbering.resolveLocation(cmd.locationCode() != null ? cmd.locationCode()
                : cmd.actor() == null ? null : numbering.locationOfServicePoint(cmd.actor().actingLocation()));
        Station dept = walkIn ? stations.station(cmd.walkInStationId()) : stations.station(todays.get(0).getStationId());
        SeriesSelector.Choice choice;
        if (cmd.seriesOverride() != null && !cmd.seriesOverride().isBlank()) {
            TicketSeries chosen = numbering.series(cmd.seriesOverride().trim().toUpperCase())
                    .filter(TicketSeries::isActive).orElseThrow(() -> ApiException.validation("Unknown or inactive series " + cmd.seriesOverride()));
            choice = new SeriesSelector.Choice(chosen, null);
        } else {
            choice = numbering.choose(location, category, dept);
        }
        if (choice.isRedirect()) {
            throw new ApiException(HttpStatus.valueOf(422), "REDIRECT", choice.rule().getMessageEn())
                    .with("message_ms", choice.rule().getMessageBm()).with("message_en", choice.rule().getMessageEn());
        }

        Visit v = open.orElseGet(() -> Visit.planned(p.getId(), props.getFacility(), today, now));
        v.checkIn(cmd.channel(), category, cmd.presence(), cmd.language(), now);
        v.assignSeries(choice.series().code(), location, now);
        if (cmd.selfPaid()) {
            v.markSelfPaid(cmd.hisEncounterId(), now); // encounter open at the HIS: no registration counter (docs/spec/13 §2)
        }
        if (cmd.groupOfVisitId() != null) {
            v.joinGroup(groupFor(cmd.groupOfVisitId(), p, today, cmd.channel(), now), now); // REQ-62
        }
        v = visits.saveAndFlush(v);
        todays.forEach(a -> a.markCheckedIn(now));

        if (walkIn) {
            Station s = stations.station(cmd.walkInStationId());
            steps.save(new JourneyStep(v.getId(), s.getId(), 1, JourneyStep.Origin.STAFF, null, null));
        }

        // The journey module builds and activates the steps; the queue module issues the ticket. Same transaction.
        events.publishEvent(new VisitEvents.VisitCheckedIn(v.getId(), cmd.allowEarly() || counter));

        List<JourneyStep> journey = steps.findByVisitIdOrderBySeqAsc(v.getId());
        String token = tokens.issueForVisit(v.getId(), today, cmd.channel().name());

        Map<String, Object> payload = new HashMap<>();
        payload.put("visit_id", v.getId().toString());
        payload.put("ticket", v.getTicketNo());
        payload.put("mrn", p.getMrn());
        payload.put("his_appt_ids", todays.stream().map(Appointment::getHisApptId).toList());
        payload.put("checked_in_at", now.toString());
        payload.put("channel", cmd.channel().name());
        if (v.getGroupId() != null) {
            payload.put("group_id", v.getGroupId().toString());
        }
        outbox.publish(DomainEvent.of(EventTypes.VISIT_CHECKED_IN, "visit", v.getId().toString(), payload).at(null, null, v.getId()));
        audit.record(cmd.actor(), "visit.check_in", "visit", v.getId().toString(), null,
                Map.of("ticket", String.valueOf(v.getTicketNo()), "channel", cmd.channel().name(), "category", category,
                        "series", String.valueOf(v.getSeriesCode()), "location", String.valueOf(location), "group", String.valueOf(v.getGroupId())));
        return new CheckInResult(v, journey, token, tokens.trackerUrl(token), false);
    }

    // ---- family group (REQ-62, docs/spec/02 §13) -----------------------------------------------------------------

    /** Maximum visits in one family group. */
    public static final int GROUP_MAX = 4;

    /**
     * The group of the visit named by the first member's tracker token, created on first use. The anchor visit must be
     * today's, at this facility and still open; the group holds at most {@link #GROUP_MAX} visits.
     */
    private UUID groupFor(UUID anchorVisitId, Patient joining, LocalDate today, Visit.Channel channel, Instant now) {
        Visit anchor = visits.findById(anchorVisitId).orElseThrow(() -> ApiException.notFound("visit"));
        if (!anchor.getServiceDate().equals(today) || anchor.isTerminal() || !anchor.getFacilityCode().equals(props.getFacility())) {
            throw ApiException.conflict("GROUP_CLOSED", "The family member's visit is no longer open today");
        }
        if (anchor.getPatientId().equals(joining.getId())) {
            throw ApiException.conflict("GROUP_SAME_PATIENT", "This is the same patient as the first ticket");
        }
        UUID groupId = anchor.getGroupId();
        if (groupId == null) {
            VisitGroup g = groups.save(new VisitGroup(props.getFacility(), today, channel.name(), now));
            anchor.joinGroup(g.getId(), now);
            visits.save(anchor);
            return g.getId();
        }
        if (visits.countByGroupId(groupId) >= GROUP_MAX) {
            throw ApiException.conflict("GROUP_FULL", "At most " + GROUP_MAX + " patients in one family group");
        }
        return groupId;
    }

    /** The visits of this visit's family group in registration order; just the visit itself without a group. */
    public List<Visit> groupMembers(Visit v) {
        return v.getGroupId() == null ? List.of(v) : visits.findByGroupIdOrderByCreatedAtAsc(v.getGroupId());
    }

    /**
     * REQ-62 group view, or null without a group. Tracker tokens are included only with {@code requesterTokenHash}
     * (API-P20, read with the patient's own token) and are derived, not minted, so a refresh stores nothing new; the
     * kiosk slip and the tracker snapshot carry tickets and statuses only.
     */
    public VisitViews.GroupView groupView(Visit v, String requesterTokenHash, String via) {
        if (v.getGroupId() == null) {
            return null;
        }
        List<Visit> members = groupMembers(v);
        return new VisitViews.GroupView(v.getGroupId(), members.size(), GROUP_MAX, members.stream()
                .map(m -> new VisitViews.GroupMember(m.getId(), m.getTicketNo(), m.getStatus().name(),
                        requesterTokenHash == null ? null : tokens.groupTokenFor(requesterTokenHash, m.getId(), m.getServiceDate()), m.getId().equals(v.getId())))
                .toList());
    }

    /** Earliest appointment minus the station's check-in window (docs/spec/03 §5). */
    private Instant opensAt(List<Appointment> todays) {
        return todays.stream()
                .map(a -> a.getScheduledAt().minus(Duration.ofMinutes(stations.checkInWindowMin(stations.station(a.getStationId())))))
                .min(Comparator.naturalOrder()).orElse(null);
    }

    /** The first configured category whose rule holds (docs/spec/02 §8.5); STANDARD otherwise. */
    public String deriveCategory(Patient p, LocalDate on) {
        return deriveCategory(p, on, Set.of());
    }

    public String deriveCategory(Patient p, LocalDate on, Set<String> declared) {
        return numbering.deriveCategory(p.ageOn(on), p.getNationality(), p.flags(), declared == null ? Set.of() : declared);
    }

    @Transactional(readOnly = true)
    public Optional<Patient> patientByMrn(String mrn) {
        return hisData.findByMrn(mrn);
    }

    // ---- lifecycle used by journey and queue ------------------------------------------------------------

    @Transactional
    public Visit get(UUID visitId) {
        return visits.findById(visitId).orElseThrow(() -> ApiException.notFound("visit"));
    }

    @Transactional
    public void assignTicketIfAbsent(UUID visitId, String ticket) {
        get(visitId).assignTicketIfAbsent(ticket, Instant.now(clock));
    }

    @Transactional
    public void assignTicketIfAbsent(UUID visitId, String ticket, String seriesCode) {
        Visit v = get(visitId);
        v.assignSeries(seriesCode, null, Instant.now(clock));
        v.assignTicketIfAbsent(ticket, Instant.now(clock));
    }

    @Transactional
    public void changeCategory(UUID visitId, String category, Instant now) {
        get(visitId).changeCategory(category, now);
    }

    @Transactional
    public void markInProgress(UUID visitId) {
        get(visitId).markInProgress(Instant.now(clock));
    }

    @Transactional
    public void complete(UUID visitId) {
        Instant now = Instant.now(clock);
        Visit v = get(visitId);
        if (v.isTerminal()) {
            return;
        }
        v.complete(now);
        List<JourneyStep> journey = steps.findByVisitIdOrderBySeqAsc(visitId);
        journey.stream().filter(s -> s.getAppointmentId() != null).forEach(s ->
                appointments.findById(s.getAppointmentId()).ifPresent(a -> a.markFulfilled(now)));
        long totalMin = v.getOpenedAt() == null ? 0 : Duration.between(v.getOpenedAt(), now).toMinutes();
        Map<String, Object> payload = new HashMap<>();
        payload.put("visit_id", visitId.toString());
        payload.put("ticket", v.getTicketNo());
        payload.put("completed_at", now.toString());
        payload.put("total_min", totalMin);
        payload.put("summary", journey.stream().map(s -> Map.of(
                "station", s.getStationId(),
                "start", s.getStartedAt() == null ? "" : s.getStartedAt().toString(),
                "end", s.getEndedAt() == null ? "" : s.getEndedAt().toString())).toList());
        outbox.publish(DomainEvent.of(EventTypes.VISIT_COMPLETED, "visit", visitId.toString(), payload).at(null, null, visitId));
        outbox.publish(DomainEvent.of(EventTypes.TRACKER_DONE, "visit", visitId.toString(), payload).at(null, null, visitId));
    }

    /** API-S10 (REQ-18): the doctor's order; the queue module reorders the live entries. */
    @Transactional
    public Visit markUrgent(UUID visitId, String reason, Actor actor) {
        Instant now = Instant.now(clock);
        Visit v = get(visitId);
        if (v.isTerminal()) {
            throw ApiException.conflict("STATE_CONFLICT", "Visit is " + v.getStatus());
        }
        v.markUrgent(now);
        audit.record(actor, "visit.mark_urgent", "visit", visitId.toString(), null, Map.of("reason", String.valueOf(reason), "ticket", String.valueOf(v.getTicketNo())));
        return v;
    }

    /** API-P05 (REQ-08): "I'm here" / "wait elsewhere"; the queue module applies it to the live entries and the hold. */
    @Transactional
    public Visit setPresence(UUID visitId, Visit.Presence presence) {
        Visit v = get(visitId);
        v.setPresence(presence, Instant.now(clock));
        return v;
    }

    /** EC-10: the end-of-day sweep closes what is still open as ABANDONED, with the same events a completion sends. */
    @Transactional
    public void abandon(UUID visitId, Actor actor) {
        Instant now = Instant.now(clock);
        Visit v = get(visitId);
        if (v.isTerminal()) {
            return;
        }
        v.abandon(now);
        List<JourneyStep> journey = steps.findByVisitIdOrderBySeqAsc(visitId);
        journey.stream().filter(s -> !s.isFinished()).forEach(s -> s.cancel(now));
        Map<String, Object> payload = new HashMap<>();
        payload.put("visit_id", visitId.toString());
        payload.put("ticket", v.getTicketNo());
        payload.put("completed_at", now.toString());
        payload.put("status", "ABANDONED");
        payload.put("total_min", v.getOpenedAt() == null ? 0 : Duration.between(v.getOpenedAt(), now).toMinutes());
        outbox.publish(DomainEvent.of(EventTypes.VISIT_COMPLETED, "visit", visitId.toString(), payload).at(null, null, visitId));
        outbox.publish(DomainEvent.of(EventTypes.TRACKER_DONE, "visit", visitId.toString(), payload).at(null, null, visitId));
        audit.record(actor, "visit.abandon", "visit", visitId.toString(), null, Map.of("ticket", String.valueOf(v.getTicketNo()), "reason", "END_OF_DAY"));
    }

    @Transactional(readOnly = true)
    public List<JourneyStep> journey(UUID visitId) {
        return steps.findByVisitIdOrderBySeqAsc(visitId);
    }

    @Transactional(readOnly = true)
    public PatientRef patientOf(Visit v) {
        return patients.findById(v.getPatientId()).map(p -> hisData.ref(p, v.getServiceDate())).orElse(null);
    }
}
