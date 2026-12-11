package my.gov.moh.hqs.core.journey;

import my.gov.moh.hqs.core.admin.SequencingRule;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.HisOrder;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitEvents;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * The journey engine (docs/spec/03). Skeleton scope: DEPENDENCY, LAST, CONDITIONAL and a simple LOAD_BALANCE.
 * All listeners run synchronously inside the publishing transaction.
 */
@Component
public class JourneyEngine {

    private static final Logger log = LoggerFactory.getLogger(JourneyEngine.class);

    private final VisitRepositories.JourneySteps steps;
    private final VisitRepositories.Visits visits;
    private final VisitRepositories.Appointments appointments;
    private final VisitRepositories.HisOrders orders;
    private final VisitService visitService;
    private final StationService stations;
    private final QueueQueries queueQueries;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final QueueService queue;
    private final AuditService audit;
    private final HqsProperties props;

    public JourneyEngine(VisitRepositories.JourneySteps steps, VisitRepositories.Visits visits, VisitRepositories.Appointments appointments,
                         VisitRepositories.HisOrders orders, VisitService visitService, StationService stations, QueueQueries queueQueries,
                         ApplicationEventPublisher events, Clock clock, QueueService queue, AuditService audit, HqsProperties props) {
        this.steps = steps;
        this.visits = visits;
        this.appointments = appointments;
        this.orders = orders;
        this.visitService = visitService;
        this.stations = stations;
        this.queueQueries = queueQueries;
        this.events = events;
        this.clock = clock;
        this.queue = queue;
        this.audit = audit;
        this.props = props;
    }

    // ---- build at check-in (docs/spec/03 §2) --------------------------------------------------------------

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onCheckedIn(VisitEvents.VisitCheckedIn e) {
        Visit v = visitService.get(e.visitId());
        List<JourneyStep> existing = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(v.getId()));
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));

        // 1. candidates from today's appointments and active orders
        for (Appointment a : appointments.findByPatientIdAndServiceDateOrderByScheduledAtAsc(v.getPatientId(), v.getServiceDate())) {
            if (a.isOpen() || a.getStatus() == Appointment.Status.CHECKED_IN) {
                ensureStep(existing, v, a.getStationId(), JourneyStep.Origin.APPOINTMENT, a.getId(), null);
            }
        }
        for (HisOrder o : orders.findByPatientIdAndServiceDateAndStatus(v.getPatientId(), v.getServiceDate(), "ACTIVE")) {
            if (o.getStationId() != null) {
                ensureStep(existing, v, o.getStationId(), JourneyStep.Origin.HIS_ORDER, null, o.getId());
            }
        }
        // 1b. FIRST rule: a registration counter before anything else, for the configured check-in channels
        applyFirst(existing, v, stationById);
        // 2. rules, 3. seq, 4. activate
        applyRules(existing, stationById);
        renumber(existing, stationById);
        steps.saveAll(existing);
        advance(v, existing, stationById);
    }

    // ---- orders arriving during the day (docs/spec/03 §4) -------------------------------------------------

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onOrder(VisitEvents.HisOrderReceived e) {
        HisOrder o = orders.findById(e.orderId()).orElse(null);
        if (o == null || o.getStationId() == null) {
            return;
        }
        Optional<Visit> open = visits.findOpen(e.patientId(), o.getStationId() == null ? "" : stations.station(o.getStationId()).getFacilityCode(), LocalDate.now(clock));
        if (open.isEmpty() || open.get().getStatus() == Visit.Status.PLANNED) {
            return; // picked up at check-in
        }
        Visit v = open.get();
        List<JourneyStep> existing = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(v.getId()));
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        JourneyStep step = ensureStep(existing, v, o.getStationId(), JourneyStep.Origin.HIS_ORDER, null, o.getId());
        applyRules(existing, stationById);
        renumber(existing, stationById);
        steps.saveAll(existing);
        if (o.getKind() == HisOrder.Kind.PRESCRIPTION) {
            // the pharmacy entry exists from the prescription onwards, in SCREENING, ineligible until READY (REQ-16, EC-12)
            events.publishEvent(new VisitEvents.StepActivated(v.getId(), step.getId(), step.getStationId(), "SCREENING"));
        }
        advance(v, existing, stationById);
    }

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onOrderCancelled(VisitEvents.HisOrderCancelled e) {
        orders.findById(e.orderId()).ifPresent(o -> visits.findOpen(e.patientId(), props(o), LocalDate.now(clock)).ifPresent(v ->
                steps.findByVisitIdOrderBySeqAsc(v.getId()).stream()
                        .filter(s -> o.getId().equals(s.getHisOrderId()) && (s.getStatus() == JourneyStep.Status.PLANNED || s.getStatus() == JourneyStep.Status.READY))
                        .forEach(s -> s.cancel(Instant.now(clock)))));
    }

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onAppointmentAdded(VisitEvents.AppointmentAddedToday e) {
        appointments.findById(e.appointmentId()).ifPresent(a -> visits.findOpen(e.patientId(), stations.station(a.getStationId()).getFacilityCode(), LocalDate.now(clock)).ifPresent(v -> {
            List<JourneyStep> existing = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(v.getId()));
            Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
            ensureStep(existing, v, a.getStationId(), JourneyStep.Origin.APPOINTMENT, a.getId(), null);
            applyRules(existing, stationById);
            renumber(existing, stationById);
            steps.saveAll(existing);
            advance(v, existing, stationById);
        }));
    }

    // ---- advancing when a station visit is done (docs/spec/03 §4) -----------------------------------------

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onOutbox(OutboxPublisher.OutboxRecorded recorded) {
        if (!EventTypes.ENTRY_DONE.equals(recorded.event().type()) || recorded.event().visitId() == null) {
            return;
        }
        UUID visitId = recorded.event().visitId();
        Object stepId = recorded.event().payload().get("step_id");
        Visit v = visitService.get(visitId);
        List<JourneyStep> existing = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(visitId));
        Instant now = Instant.now(clock);
        existing.stream().filter(s -> stepId != null && s.getId().toString().equals(stepId.toString())).forEach(s -> s.done(now));
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        advance(v, existing, stationById);
    }

    // ---- staff operations (API-S13, API-S14, API-S09) and the end-of-day sweep (EC-10) ----------------------

    public enum Position { NEXT, LAST }

    /**
     * API-S13 (EC-03, EC-08): a STAFF step at the station. NEXT makes every other pending step wait for it, so it is
     * activated as soon as the current station is done (or at once when nothing is live); LAST waits for everything.
     */
    @Transactional
    public List<JourneyStep> addStep(UUID visitId, String stationId, Position position, Actor actor) {
        Visit v = visitService.get(visitId);
        if (v.isTerminal() || v.getStatus() == Visit.Status.PLANNED) {
            throw ApiException.conflict("STATE_CONFLICT", "Visit is " + v.getStatus());
        }
        Station target = stations.station(stationId);
        if (!target.isOpen()) {
            throw ApiException.conflict("STATION_CLOSED", "Station " + stationId + " is closed");
        }
        List<JourneyStep> journey = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(visitId));
        if (journey.stream().anyMatch(s -> s.getStationId().equals(stationId) && s.isPendingOrLive())) {
            throw ApiException.conflict("STEP_EXISTS", "The journey already has a step at " + stationId);
        }
        JourneyStep added = new JourneyStep(visitId, stationId, journey.size() + 1, JourneyStep.Origin.STAFF, null, null);
        if (position == Position.LAST) {
            journey.stream().filter(JourneyStep::isPendingOrLive).forEach(added::dependOn);
        } else {
            journey.stream().filter(s -> s.getStatus() == JourneyStep.Status.PLANNED || s.getStatus() == JourneyStep.Status.READY).forEach(s -> s.dependOn(added));
        }
        journey.add(added);
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        renumber(journey, stationById);
        steps.saveAll(journey);
        advance(v, journey, stationById);
        audit.record(actor, "journey.add_step", "visit", visitId.toString(), null, Map.of("station", stationId, "position", position.name()));
        return steps.findByVisitIdOrderBySeqAsc(visitId);
    }

    /** API-S14: the counter releases the next pending step now (the check-in window is enforced at check-in, not here). */
    @Transactional
    public List<JourneyStep> allowEarly(UUID visitId, Actor actor) {
        Visit v = visitService.get(visitId);
        List<JourneyStep> journey = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(visitId));
        journey.stream().filter(s -> s.getStatus() == JourneyStep.Status.PLANNED || s.getStatus() == JourneyStep.Status.READY)
                .findFirst().ifPresent(s -> s.allowEarly(actor.effectiveUser()));
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        advance(v, journey, stationById);
        audit.record(actor, "journey.allow_early", "visit", visitId.toString(), null, Map.of());
        return steps.findByVisitIdOrderBySeqAsc(visitId);
    }

    /** API-S09: the current step ends (SKIPPED, "transferred") and a STAFF step at the target becomes ACTIVE at once. */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onTransferRequested(VisitEvents.TransferRequested e) {
        Instant now = Instant.now(clock);
        Visit v = visitService.get(e.visitId());
        List<JourneyStep> journey = new ArrayList<>(steps.findByVisitIdOrderBySeqAsc(v.getId()));
        JourneyStep from = journey.stream().filter(s -> s.getId().equals(e.fromStepId())).findFirst()
                .orElseThrow(() -> ApiException.notFound("journey step"));
        if (!from.isFinished()) {
            from.skip(now);
        }
        JourneyStep to = new JourneyStep(v.getId(), e.toStationId(), from.getSeq(), JourneyStep.Origin.STAFF, from.getAppointmentId(), from.getHisOrderId());
        journey.stream().filter(s -> s != from && s.getDependsOn().contains(from.getId())).forEach(s -> s.dependOn(to));
        journey.add(to);
        Map<String, Station> stationById = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        renumber(journey, stationById);
        to.activate(now);
        steps.saveAll(journey);
        events.publishEvent(new VisitEvents.StepActivated(v.getId(), to.getId(), to.getStationId(), null));
    }

    /** EC-10: one hour after the latest station closing time, what is still open today becomes ABANDONED. Every 10 minutes. */
    @Scheduled(cron = "0 */10 * * * *")
    public void endOfDayTick() {
        LocalDate today = LocalDate.now(clock);
        LocalTime latest = stations.stations().stream().map(Station::getClosesAt).filter(java.util.Objects::nonNull).max(LocalTime::compareTo).orElse(null);
        if (latest == null) {
            return;
        }
        ZonedDateTime cutoff = today.atTime(latest).plusHours(1).atZone(clock.getZone());
        if (!Instant.now(clock).isBefore(cutoff.toInstant())) {
            int n = sweepEndOfDay(today, Actor.system());
            if (n > 0) {
                log.info("end-of-day sweep closed {} visits of {}", n, today);
            }
        }
    }

    /** The sweep itself, callable from tests and operations: live entries cancelled, open steps cancelled, visits ABANDONED. */
    @Transactional
    public int sweepEndOfDay(LocalDate day, Actor actor) {
        int n = 0;
        for (Visit v : visits.findActiveOn(props.getFacility(), day)) {
            queue.cancelLive(v.getId(), actor);
            visitService.abandon(v.getId(), actor);
            n++;
        }
        return n;
    }

    // ---- internals ----------------------------------------------------------------------------------------

    private JourneyStep ensureStep(List<JourneyStep> existing, Visit v, String stationId, JourneyStep.Origin origin, UUID appointmentId, UUID orderId) {
        for (JourneyStep s : existing) {
            if (s.getStationId().equals(stationId) && s.isPendingOrLive()) {
                return s; // EC-01: one step per station
            }
        }
        JourneyStep s = new JourneyStep(v.getId(), stationId, existing.size() + 1, origin, appointmentId, orderId);
        existing.add(s);
        return s;
    }

    /**
     * FIRST (docs/spec/03 §3.6): when the visit's check-in channel is listed (or no channel is listed), add a step at a
     * station of the given type, preferring the one at the visit's issuing location. The ordering part is in applyRules.
     */
    void applyFirst(List<JourneyStep> journey, Visit v, Map<String, Station> stationById) {
        if (v.isSelfPaid()) {
            return; // the encounter is already open and the fee settled at self-check-in (docs/spec/13 §2)
        }
        for (SequencingRule rule : stations.activeRules()) {
            if (rule.getType() != SequencingRule.Type.FIRST) {
                continue;
            }
            List<String> channels = rule.list("channels");
            if (!channels.isEmpty() && (v.getCheckInChannel() == null || !channels.contains(v.getCheckInChannel().name()))) {
                continue;
            }
            Station.Type type = Station.Type.valueOf(rule.string("station_type"));
            stationById.values().stream()
                    .filter(st -> st.getType() == type && st.isOpen())
                    .min(Comparator.comparing((Station st) -> !java.util.Objects.equals(st.getLocationCode(), v.getIssuingLocation()))
                            .thenComparingInt(Station::getSortOrder))
                    .ifPresent(st -> ensureStep(journey, v, st.getId(), JourneyStep.Origin.RULE, null, null));
        }
    }

    /** Applies DEPENDENCY, CONDITIONAL, LAST and FIRST in priority order (docs/spec/03 §3). */
    void applyRules(List<JourneyStep> journey, Map<String, Station> stationById) {
        for (SequencingRule rule : stations.activeRules()) {
            switch (rule.getType()) {
                case DEPENDENCY -> {
                    Station.Type before = Station.Type.valueOf(rule.string("before"));
                    Station.Type after = Station.Type.valueOf(rule.string("after"));
                    List<JourneyStep> befores = ofType(journey, stationById, before);
                    for (JourneyStep a : ofType(journey, stationById, after)) {
                        befores.forEach(a::dependOn);
                    }
                }
                case LAST -> {
                    Station.Type type = Station.Type.valueOf(rule.string("station_type"));
                    for (JourneyStep last : ofType(journey, stationById, type)) {
                        journey.stream().filter(s -> s != last && stationById.get(s.getStationId()).getType() != type && !s.isFinished())
                                .forEach(last::dependOn);
                    }
                }
                case CONDITIONAL -> {
                    Station.Type insert = Station.Type.valueOf(rule.string("insert"));
                    List<JourneyStep> inserted = ofType(journey, stationById, insert);
                    if (inserted.isEmpty()) {
                        break;
                    }
                    for (String t : rule.list("after")) {
                        for (JourneyStep a : ofType(journey, stationById, Station.Type.valueOf(t))) {
                            inserted.forEach(i -> i.dependOn(a));
                        }
                    }
                    for (String t : rule.list("before")) {
                        for (JourneyStep b : ofType(journey, stationById, Station.Type.valueOf(t))) {
                            inserted.forEach(b::dependOn);
                        }
                    }
                }
                case FIRST -> {
                    Station.Type type = Station.Type.valueOf(rule.string("station_type"));
                    List<JourneyStep> firsts = ofType(journey, stationById, type);
                    if (!firsts.isEmpty()) {
                        journey.stream().filter(s -> !firsts.contains(s) && !s.isFinished()
                                        && stationById.get(s.getStationId()) != null && stationById.get(s.getStationId()).getType() != type)
                                .forEach(s -> firsts.forEach(s::dependOn));
                    }
                }
                default -> { /* LOAD_BALANCE and VIRTUAL_QUEUE are applied at activation and in the queue module */ }
            }
        }
    }

    private List<JourneyStep> ofType(List<JourneyStep> journey, Map<String, Station> stationById, Station.Type type) {
        return journey.stream().filter(s -> !s.isFinished() && stationById.get(s.getStationId()) != null && stationById.get(s.getStationId()).getType() == type).toList();
    }

    /** Topological order; ties by appointment time, then by station sort order. */
    void renumber(List<JourneyStep> journey, Map<String, Station> stationById) {
        Map<UUID, JourneyStep> byId = journey.stream().collect(Collectors.toMap(JourneyStep::getId, Function.identity()));
        Map<UUID, Instant> apptTime = journey.stream().filter(s -> s.getAppointmentId() != null)
                .collect(Collectors.toMap(JourneyStep::getId, s -> appointments.findById(s.getAppointmentId()).map(Appointment::getScheduledAt).orElse(Instant.MAX)));
        List<JourneyStep> ordered = new ArrayList<>();
        List<JourneyStep> remaining = new ArrayList<>(journey);
        while (!remaining.isEmpty()) {
            List<JourneyStep> free = remaining.stream()
                    .filter(s -> s.getDependsOn().stream().allMatch(d -> !byId.containsKey(d) || ordered.contains(byId.get(d)) || byId.get(d).isFinished()))
                    .sorted(Comparator.<JourneyStep, Instant>comparing(s -> apptTime.getOrDefault(s.getId(), Instant.MAX))
                            .thenComparing(s -> stationById.get(s.getStationId()).getSortOrder()))
                    .toList();
            if (free.isEmpty()) {
                log.warn("rule cycle in journey of visit {}; keeping insertion order", journey.get(0).getVisitId());
                ordered.addAll(remaining);
                break;
            }
            ordered.add(free.get(0));
            remaining.remove(free.get(0));
        }
        int seq = 1;
        for (JourneyStep s : ordered) {
            s.setSeq(seq++);
        }
    }

    /** Marks READY steps, activates one of them (LOAD_BALANCE) and completes the visit when nothing is left. */
    void advance(Visit v, List<JourneyStep> journey, Map<String, Station> stationById) {
        Instant now = Instant.now(clock);
        Map<UUID, JourneyStep> byId = journey.stream().collect(Collectors.toMap(JourneyStep::getId, Function.identity()));
        boolean anyLive = journey.stream().anyMatch(s -> s.getStatus() == JourneyStep.Status.ACTIVE
                && stationById.get(s.getStationId()).getType() != Station.Type.PHARMACY);
        List<JourneyStep> ready = new ArrayList<>();
        for (JourneyStep s : journey) {
            if (s.getStatus() == JourneyStep.Status.PLANNED || s.getStatus() == JourneyStep.Status.READY) {
                boolean depsDone = s.getDependsOn().stream().allMatch(d -> !byId.containsKey(d) || byId.get(d).isFinished());
                Station st = stationById.get(s.getStationId());
                if (depsDone && st != null && st.isOpen()) {
                    s.ready();
                    ready.add(s);
                }
            }
        }
        // pharmacy becomes ACTIVE as soon as its dependencies are done; its entry already exists (REQ-16)
        for (JourneyStep s : ready) {
            if (stationById.get(s.getStationId()).getType() == Station.Type.PHARMACY) {
                s.activate(now);
                events.publishEvent(new VisitEvents.StepActivated(v.getId(), s.getId(), s.getStationId(), "SCREENING"));
            }
        }
        ready.removeIf(s -> stationById.get(s.getStationId()).getType() == Station.Type.PHARMACY);
        if (!anyLive && !ready.isEmpty()) {
            JourneyStep next = ready.stream().min(Comparator.comparingInt(s -> queueQueries.waitingCount(s.getStationId()))).orElseThrow();
            next.activate(now);
            events.publishEvent(new VisitEvents.StepActivated(v.getId(), next.getId(), next.getStationId(), null));
        }
        steps.saveAll(journey);
        boolean allFinished = journey.stream().allMatch(JourneyStep::isFinished);
        if (allFinished && !journey.isEmpty() && v.getStatus() != Visit.Status.PLANNED) {
            visitService.complete(v.getId());
        }
    }

    private String props(HisOrder o) {
        return o.getStationId() == null ? "" : stations.station(o.getStationId()).getFacilityCode();
    }
}
