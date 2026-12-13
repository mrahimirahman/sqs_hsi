package my.gov.moh.hqs.core.lab;

import my.gov.moh.hqs.core.admin.PriorityCategory;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.queue.QueueEntry;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.queue.QueueRepositories;
import my.gov.moh.hqs.core.queue.QueueService;
import my.gov.moh.hqs.core.queue.QueueViews;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.DomainEvent;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.HisOrder;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.LabOrder;
import my.gov.moh.hqs.core.visit.LabOrders;
import my.gov.moh.hqs.core.visit.PatientRef;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitEvents;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The blood-lab queue (Phase 2 "Lab", V16). Calling, recall, skip and no-show are the station queue's own commands;
 * this service adds the lab board (API-S27), "sample taken" (API-S28), the collection record whatever path completes
 * the lab entry, the fasting weight before {@code FASTING_PRIORITY_UNTIL}, EV-19 lab.stage_changed and the tracker's
 * lab status.
 */
@Service
public class LabService {

    private final LabOrders labOrders;
    private final VisitRepositories.HisOrders orders;
    private final VisitRepositories.Visits visits;
    private final VisitRepositories.JourneySteps steps;
    private final VisitService visitService;
    private final QueueService queue;
    private final QueueQueries queries;
    private final QueueRepositories.Entries entries;
    private final StationService stations;
    private final OutboxPublisher outbox;
    private final AuditService audit;
    private final HqsProperties props;
    private final Clock clock;
    private volatile LocalTime fastingPriorityUntil;

    public LabService(LabOrders labOrders, VisitRepositories.HisOrders orders, VisitRepositories.Visits visits, VisitRepositories.JourneySteps steps,
                      VisitService visitService, QueueService queue, QueueQueries queries, QueueRepositories.Entries entries, StationService stations,
                      OutboxPublisher outbox, AuditService audit, HqsProperties props, Clock clock,
                      @Value("${hqs.lab.fasting-priority-until:10:00}") String fastingPriorityUntil) {
        this.labOrders = labOrders;
        this.orders = orders;
        this.visits = visits;
        this.steps = steps;
        this.visitService = visitService;
        this.queue = queue;
        this.queries = queries;
        this.entries = entries;
        this.stations = stations;
        this.outbox = outbox;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
        this.fastingPriorityUntil = fastingPriorityUntil == null || fastingPriorityUntil.isBlank() ? LabRules.FASTING_PRIORITY_UNTIL : LocalTime.parse(fastingPriorityUntil);
    }

    public LocalTime fastingPriorityUntil() {
        return fastingPriorityUntil;
    }

    /** Operations (and tests) may move the cut-off; the next queue change or the minute sweep applies it. */
    public void fastingPriorityUntil(LocalTime until) {
        this.fastingPriorityUntil = until == null ? LabRules.FASTING_PRIORITY_UNTIL : until;
    }

    // ---- API-S27: the lab board ------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public LabViews.LabBoard board(String stationId, String language) {
        Station station = requireLab(stationId);
        LocalDate today = LocalDate.now(clock.withZone(props.zone()));
        QueueViews.StationQueue q = queries.stationQueue(stationId, language);
        Map<UUID, LabViews.LabInfo> infoByVisit = new HashMap<>();
        List<LabViews.LabEntry> waiting = new ArrayList<>();
        List<LabViews.LabEntry> called = new ArrayList<>();
        List<LabViews.LabEntry> missed = new ArrayList<>();
        for (QueueViews.EntryView e : q.entries()) {
            LabViews.LabInfo info = infoByVisit.computeIfAbsent(e.visitId(), this::infoForVisit);
            LabViews.LabEntry le = new LabViews.LabEntry(e, info);
            switch (e.status()) {
                case "WAITING" -> waiting.add(le);
                case "CALLED", "SERVING" -> called.add(le);
                default -> missed.add(le);
            }
        }
        // collected and result-ready columns: today's orders at this station, one card per patient
        Map<UUID, List<LabOrder>> byPatient = new LinkedHashMap<>();
        for (LabOrder l : labOrders.activeAt(stationId, today)) {
            if (l.getCollectedAt() == null) {
                continue;
            }
            orders.findById(l.getId()).ifPresent(o -> byPatient.computeIfAbsent(o.getPatientId(), k -> new ArrayList<>()).add(l));
        }
        List<LabViews.LabCard> collected = new ArrayList<>();
        List<LabViews.LabCard> ready = new ArrayList<>();
        for (Map.Entry<UUID, List<LabOrder>> p : byPatient.entrySet()) {
            LabViews.LabInfo info = merge(p.getValue());
            Optional<Visit> v = visits.findOpen(p.getKey(), station.getFacilityCode(), today);
            PatientRef patient = v.map(visitService::patientOf).orElse(null);
            LabViews.LabCard card = new LabViews.LabCard(v.map(Visit::getId).orElse(null), v.map(Visit::getTicketNo).orElse(null), patient, info);
            boolean allReady = p.getValue().stream().allMatch(l -> l.getResultReadyAt() != null);
            (allReady ? ready : collected).add(card);
        }
        collected.sort(Comparator.comparing((LabViews.LabCard c) -> c.lab().collectedAt(), Comparator.nullsLast(Comparator.naturalOrder())).reversed());
        ready.sort(Comparator.comparing((LabViews.LabCard c) -> c.lab().resultReadyAt(), Comparator.nullsLast(Comparator.naturalOrder())).reversed());
        Map<String, Object> stationMap = new HashMap<>(q.station());
        return new LabViews.LabBoard(stationMap, new LabViews.Counts(waiting.size(), called.size(), collected.size(), ready.size()),
                waiting, called, missed, collected, ready, fastingPriorityUntil.toString(), Instant.now(clock));
    }

    // ---- API-S28: sample taken ---------------------------------------------------------------------------------

    public record Collected(QueueEntry entry, LabViews.LabInfo lab) {
    }

    /**
     * "Sampel diambil": records the collection on the patient's open lab orders at this station and completes the lab
     * entry (serve-start first when it was only called), so the journey moves on, or holds the clinic for the result.
     */
    @Transactional
    public Collected collected(UUID entryId, Actor actor) {
        QueueEntry e = queries.entry(entryId).orElseThrow(() -> ApiException.notFound("entry"));
        requireLab(e.getStationId());
        if (!actor.mayOperate(e.getStationId())) {
            throw ApiException.forbidden("Not allowed to operate station " + e.getStationId());
        }
        if (e.getStatus() != QueueEntry.Status.CALLED && e.getStatus() != QueueEntry.Status.SERVING) {
            throw ApiException.conflict("STATE_CONFLICT", "Only a called or serving patient can have a sample taken");
        }
        markCollected(e.getVisitId(), e.getStationId(), actor.effectiveUser());
        if (e.getStatus() == QueueEntry.Status.CALLED) {
            queue.serveStart(entryId, actor);
        }
        QueueEntry done = queue.serveComplete(entryId, actor);
        audit.record(actor, "lab.collected", "entry", entryId.toString(), null, Map.of("ticket", done.getTicketNo()));
        return new Collected(done, infoForVisit(done.getVisitId()));
    }

    /** Whatever completed the lab entry (this console, the HIS call panel's serve-complete): the sample was taken. */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onOutbox(OutboxPublisher.OutboxRecorded recorded) {
        DomainEvent ev = recorded.event();
        if (ev.stationId() == null || !isLabStation(ev.stationId())) {
            return;
        }
        if (EventTypes.ENTRY_DONE.equals(ev.type()) && ev.visitId() != null) {
            markCollected(ev.visitId(), ev.stationId(), null);
            publishStage(ev.visitId(), ev.stationId(), "COLLECTED");
        } else if (EventTypes.QUEUE_UPDATED.equals(ev.type())) {
            applyFastingWeights(ev.stationId());
        }
    }

    /** MSG-09 applied by the visit module: the lab board and the tracker learn of it (the journey engine releases the clinic). */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onResultReady(VisitEvents.LabResultReady e) {
        orders.findById(e.orderId()).ifPresent(o -> {
            if (o.getStationId() == null) {
                return;
            }
            Optional<Visit> v = visits.findOpen(o.getPatientId(), stations.station(o.getStationId()).getFacilityCode(), o.getServiceDate());
            publishStage(v.map(Visit::getId).orElse(null), o.getStationId(), "RESULT_READY");
            Map<String, Object> payload = new HashMap<>();
            payload.put("station_id", o.getStationId());
            payload.put("waiting", entries.countWaiting(o.getStationId()));
            payload.put("at", Instant.now(clock).toString());
            outbox.publish(DomainEvent.of(EventTypes.QUEUE_UPDATED, "station", o.getStationId(), payload).at(o.getStationId(), null, null));
        });
    }

    // ---- fasting priority -------------------------------------------------------------------------------------

    private my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks;

    @org.springframework.beans.factory.annotation.Autowired
    void setLocks(my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks) {
        this.locks = locks;
    }

    /** Every minute, so the fasting weight ends at the cut-off even when the lab queue does not change. */
    @Scheduled(fixedDelayString = "PT60S", initialDelayString = "PT60S")
    @Transactional
    public void fastingSweep() {
        if (locks != null && !locks.tryLock("fasting-sweep")) {
            return; // another instance is running it
        }
        for (Station s : stations.stations()) {
            if (s.getType() == Station.Type.LAB) {
                applyFastingWeights(s.getId());
            }
        }
    }

    /**
     * Waiting lab entries of fasting patients weigh like a priority category until {@code FASTING_PRIORITY_UNTIL};
     * after it they return to their own category weight (standard when late). Returns the entries changed.
     */
    @Transactional
    public int applyFastingWeights(String stationId) {
        Instant now = Instant.now(clock);
        LocalTime local = now.atZone(props.zone()).toLocalTime();
        Map<String, PriorityCategory> cats = stations.priorityCategories();
        BigDecimal standard = weightOf(cats.get("STANDARD"), BigDecimal.valueOf(props.getQueue().getWeightStandard()));
        BigDecimal priority = BigDecimal.valueOf(props.getQueue().getWeightPriority());
        int n = 0;
        for (QueueEntry e : entries.liveAtStation(stationId)) {
            if (e.getStatus() != QueueEntry.Status.WAITING) {
                continue;
            }
            BigDecimal own = e.isLate() ? standard : weightOf(cats.get(e.getCategory()), standard);
            BigDecimal target = LabRules.weight(isFasting(e.getVisitId()), local, fastingPriorityUntil, own, priority);
            if (e.getWeight() == null || e.getWeight().compareTo(target) != 0) {
                e.reweigh(e.getCategory(), target, now);
                n++;
            }
        }
        return n;
    }

    // ---- tracker (API-P03) --------------------------------------------------------------------------------------

    /** The visit's lab status for the tracker, or empty when the journey has no lab step. */
    @Transactional(readOnly = true)
    public Optional<LabViews.TrackerLab> trackerStatus(UUID visitId, String language) {
        List<JourneyStep> journey = steps.findByVisitIdOrderBySeqAsc(visitId);
        Optional<JourneyStep> labStep = journey.stream().filter(s -> isLabStation(s.getStationId())).findFirst();
        if (labStep.isEmpty() || labStep.get().getStatus() == JourneyStep.Status.CANCELLED) {
            return Optional.empty();
        }
        JourneyStep lab = labStep.get();
        LabViews.LabInfo info = infoForVisit(visitId);
        QueueViews.StationRef next = journey.stream().filter(s -> s.getStatus() == JourneyStep.Status.ACTIVE && !isLabStation(s.getStationId()))
                .findFirst().map(s -> queries.stationRef(s.getStationId(), language)).orElse(null);
        return switch (lab.getStatus()) {
            case ACTIVE -> {
                Optional<QueueEntry> entry = entries.findByStepId(lab.getId());
                String status = entry.map(x -> x.getStatus().name()).orElse("WAITING");
                String stage = "CALLED".equals(status) || "SERVING".equals(status) ? "CALLED" : "WAITING";
                String sp = entry.map(QueueEntry::getServicePointId).map(id -> stations.servicePoint(id).getLabel()).orElse(null);
                yield Optional.of(new LabViews.TrackerLab(stage, false, info.fasting(), sp, null));
            }
            case DONE -> {
                boolean awaiting = labOrdersOf(visitId).stream().anyMatch(LabOrder::isAwaitingResult);
                boolean resultReady = info.resultReadyAt() != null && !awaiting;
                yield Optional.of(new LabViews.TrackerLab(resultReady ? "RESULT_READY" : "COLLECTED", awaiting, info.fasting(), null, next));
            }
            case PLANNED, READY -> Optional.of(new LabViews.TrackerLab("PLANNED", false, info.fasting(), null, null));
            default -> Optional.empty();
        };
    }

    // ---- helpers ----------------------------------------------------------------------------------------------

    private void markCollected(UUID visitId, String stationId, String by) {
        Instant now = Instant.now(clock);
        for (LabOrder l : labOrdersOf(visitId)) {
            HisOrder o = orders.findById(l.getId()).orElse(null);
            if (o != null && (o.getStationId() == null || o.getStationId().equals(stationId)) && l.collect(by, now)) {
                labOrders.save(l);
            }
        }
    }

    /** EV-19 to the lab station's staff stream; the tracker gets a position update so it reloads its snapshot. */
    private void publishStage(UUID visitId, String stationId, String stage) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("station_id", stationId);
        payload.put("stage", stage);
        payload.put("at", Instant.now(clock).toString());
        Visit v = visitId == null ? null : visits.findById(visitId).orElse(null);
        if (v != null) {
            payload.put("ticket", v.getTicketNo());
        }
        outbox.publish(DomainEvent.of(EventTypes.LAB_STAGE, "station", stationId, payload).at(stationId, null, null));
        if (v != null && entries.liveForVisit(visitId).isEmpty()) {
            // nothing live: the tracker would otherwise keep showing the lab queue ("tunggu keputusan" needs the snapshot)
            Station st = stations.station(stationId);
            Map<String, Object> tracker = new HashMap<>();
            tracker.put("station", Map.of("id", st.getId(), "name", st.getNameBm()));
            tracker.put("entry_status", "DONE");
            tracker.put("lab_stage", stage);
            outbox.publish(DomainEvent.of(EventTypes.TRACKER_POSITION, "visit", visitId.toString(), tracker).at(null, null, visitId));
        }
    }

    private List<LabOrder> labOrdersOf(UUID visitId) {
        Visit v = visits.findById(visitId).orElse(null);
        return v == null ? List.of() : labOrders.activeFor(v.getPatientId(), v.getServiceDate());
    }

    private boolean isFasting(UUID visitId) {
        return labOrdersOf(visitId).stream().anyMatch(LabOrder::isFasting);
    }

    private LabViews.LabInfo infoForVisit(UUID visitId) {
        return merge(labOrdersOf(visitId));
    }

    private LabViews.LabInfo merge(List<LabOrder> list) {
        List<String> tests = list.stream().flatMap(l -> l.getTests().stream()).map(LabOrder.Test::name).filter(Objects::nonNull).distinct().toList();
        boolean fasting = list.stream().anyMatch(LabOrder::isFasting);
        String priority = list.stream().anyMatch(l -> l.getPriority() == LabOrder.Priority.URGENT) ? "URGENT" : "ROUTINE";
        boolean wait = list.stream().anyMatch(LabOrder::isWaitForResult);
        String placement = list.stream().map(LabOrder::getPlacement).filter(Objects::nonNull).findFirst().map(Enum::name).orElse(null);
        Instant collected = list.stream().map(LabOrder::getCollectedAt).filter(Objects::nonNull).max(Comparator.naturalOrder()).orElse(null);
        Instant ready = list.isEmpty() || list.stream().anyMatch(l -> l.getResultReadyAt() == null) ? null
                : list.stream().map(LabOrder::getResultReadyAt).max(Comparator.naturalOrder()).orElse(null);
        LocalTime local = Instant.now(clock).atZone(props.zone()).toLocalTime();
        boolean fastingPriority = fasting && local.isBefore(fastingPriorityUntil);
        return new LabViews.LabInfo(tests, fasting, priority, wait, placement, collected, ready, fastingPriority);
    }

    private static BigDecimal weightOf(PriorityCategory cat, BigDecimal fallback) {
        return cat == null || cat.getWeight() == null ? fallback : cat.getWeight();
    }

    private boolean isLabStation(String stationId) {
        return stations.stations().stream().anyMatch(s -> s.getId().equals(stationId) && s.getType() == Station.Type.LAB);
    }

    private Station requireLab(String stationId) {
        Station s = stations.station(stationId);
        if (s.getType() != Station.Type.LAB) {
            throw ApiException.validation("Station " + stationId + " is not a lab");
        }
        return s;
    }
}
