package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.ServicePoint;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.visit.Appointment;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.PatientRef;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.Set;
import java.util.HashSet;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Read side of the queue: ordered station views, tracker positions, estimates (docs/spec/02 §3, §7). */
@Service
@Transactional(readOnly = true)
public class QueueQueries {

    private final QueueRepositories.Entries entries;
    private final VisitRepositories.JourneySteps steps;
    private final VisitRepositories.Visits visits;
    private final VisitRepositories.Appointments appointments;
    private final VisitService visitService;
    private final StationService stations;
    private final NumberingService numbering;
    private final HqsProperties props;
    private final Clock clock;
    private final WaitProfileService waitProfiles;

    public QueueQueries(QueueRepositories.Entries entries, VisitRepositories.JourneySteps steps, VisitRepositories.Visits visits,
                        VisitRepositories.Appointments appointments, VisitService visitService, StationService stations,
                        NumberingService numbering, HqsProperties props, Clock clock, WaitProfileService waitProfiles) {
        this.waitProfiles = waitProfiles;
        this.entries = entries;
        this.steps = steps;
        this.visits = visits;
        this.appointments = appointments;
        this.visitService = visitService;
        this.stations = stations;
        this.numbering = numbering;
        this.props = props;
        this.clock = clock;
    }

    public int waitingCount(String stationId) {
        return entries.countWaiting(stationId);
    }

    /** Ordered eligible entries of a station, as call-next would see them. */
    public List<QueueEntry> orderedEligible(String stationId) {
        Station station = stations.station(stationId);
        List<QueueEntry> live = entries.liveAtStation(stationId);
        return orderedEligible(station, live);
    }

    List<QueueEntry> orderedEligible(Station station, List<QueueEntry> live) {
        Map<UUID, JourneyStep.Status> stepStatus = stepStatuses(live);
        Map<UUID, Boolean> urgent = urgentByVisit(live);
        List<QueueEntry> eligible = live.stream().filter(OrderingPolicy.eligible(station, stepStatus, false)).toList();
        return OrderingPolicy.sorted(eligible, Instant.now(clock), urgent, groupAnchors(eligible));
    }

    // ---- family group (REQ-62, docs/spec/02 §13) ---------------------------------------------------------------

    /** A room that finished one family member within this window takes the next member first. */
    static final Duration GROUP_FOLLOW_WINDOW = Duration.ofMinutes(30);

    /** visit id → group id for the entries that belong to a family group. */
    Map<UUID, UUID> groupByVisit(List<QueueEntry> entries) {
        Map<UUID, UUID> m = new HashMap<>();
        Set<UUID> seen = new HashSet<>();
        for (QueueEntry e : entries) {
            if (seen.add(e.getVisitId())) {
                visits.findById(e.getVisitId()).map(Visit::getGroupId).ifPresent(g -> m.put(e.getVisitId(), g));
            }
        }
        return m;
    }

    /**
     * Anchor time per entry: a family member's {@code joined_at} is the earliest of the group's members in this list,
     * so the children sort adjacent (ticket order among them); everyone else keeps their own time.
     */
    java.util.function.Function<QueueEntry, Instant> groupAnchors(List<QueueEntry> entries) {
        Map<UUID, UUID> groups = groupByVisit(entries);
        if (groups.isEmpty()) {
            return QueueEntry::getJoinedAt;
        }
        Map<UUID, Instant> earliest = new HashMap<>();
        for (QueueEntry e : entries) {
            UUID g = groups.get(e.getVisitId());
            if (g != null) {
                earliest.merge(g, e.getJoinedAt(), (a, b) -> a.isBefore(b) ? a : b);
            }
        }
        return e -> {
            UUID g = groups.get(e.getVisitId());
            return g == null ? e.getJoinedAt() : earliest.getOrDefault(g, e.getJoinedAt());
        };
    }

    /**
     * What one room may call from the ordered list: (a) a member whose sibling is called or being served at another
     * room of this station is deferred, so the guardian is not asked to be in two rooms at once (EC-56); (b) the room
     * that finished a member within GROUP_FOLLOW_WINDOW takes the next waiting member first, unless an urgent entry
     * heads the list (EC-57).
     */
    List<QueueEntry> applyGroupRules(Station station, ServicePoint sp, List<QueueEntry> ordered) {
        if (ordered.isEmpty()) {
            return ordered;
        }
        Map<UUID, UUID> groups = groupByVisit(ordered);
        if (groups.isEmpty()) {
            return ordered;
        }
        Map<UUID, String> busyElsewhere = new HashMap<>();
        for (QueueEntry b : entries.calledAtStation(station.getId())) {
            if (b.getServicePointId() != null && !b.getServicePointId().equals(sp.getId())) {
                visits.findById(b.getVisitId()).map(Visit::getGroupId).ifPresent(g -> busyElsewhere.putIfAbsent(g, b.getServicePointId()));
            }
        }
        List<QueueEntry> result = new java.util.ArrayList<>(ordered.stream()
                .filter(e -> !busyElsewhere.containsKey(groups.get(e.getVisitId()))).toList());
        entries.lastDoneAt(sp.getId(), Instant.now(clock).minus(GROUP_FOLLOW_WINDOW))
                .flatMap(d -> visits.findById(d.getVisitId())).map(Visit::getGroupId).ifPresent(g -> {
                    for (int i = 1; i < result.size(); i++) {
                        if (g.equals(groups.get(result.get(i).getVisitId()))) {
                            QueueEntry head = result.get(0);
                            if (!OrderingPolicy.isUrgent(head, urgentByVisit(List.of(head)))) {
                                result.add(0, result.remove(i));
                            }
                            break;
                        }
                    }
                });
        return result;
    }

    /**
     * What call-next at this point sees: eligible entries of the series the point serves, in the series' ordering
     * (docs/spec/02 §8.4). A point without series sees every eligible entry in weighted order.
     */
    List<QueueEntry> orderedEligibleFor(Station station, List<QueueEntry> live, ServicePoint sp) {
        List<QueueEntry> ordered = orderedEligible(station, live);
        if (sp.seriesList().isEmpty()) {
            return applyGroupRules(station, sp, ordered);
        }
        List<QueueEntry> mine = ordered.stream().filter(e -> sp.serves(e.getSeriesCode())).toList();
        return applyGroupRules(station, sp, numbering.orderingFor(sp) == TicketSeries.Ordering.FIFO
                ? OrderingPolicy.sortedFifo(mine, urgentByVisit(mine), groupAnchors(mine)) : mine);
    }

    /**
     * API-S25: the entry call-next at this point would pick now, without side effects. Same selector as
     * {@link QueueService#callNext} (eligibility, weighting, the point's series and their ordering).
     */
    public Optional<QueueEntry> nextFor(String servicePointId) {
        ServicePoint sp = stations.servicePoint(servicePointId);
        Station station = stations.station(sp.getStationId());
        return orderedEligibleFor(station, entries.liveAtStation(station.getId()), sp).stream().findFirst();
    }

    /** {@link #nextFor} as the staff row view (eligible, with the visit's urgent flag). */
    public Optional<QueueViews.EntryView> nextView(String servicePointId, String language) {
        Instant now = Instant.now(clock);
        return nextFor(servicePointId).map(e -> view(e, stations.station(e.getStationId()), true, null,
                urgentByVisit(List.of(e)).getOrDefault(e.getVisitId(), false), language, now));
    }

    Map<UUID, JourneyStep.Status> stepStatuses(List<QueueEntry> live) {
        Map<UUID, JourneyStep.Status> m = new HashMap<>();
        for (QueueEntry e : live) {
            steps.findById(e.getStepId()).ifPresent(s -> m.put(s.getId(), s.getStatus()));
        }
        return m;
    }

    Map<UUID, Boolean> urgentByVisit(List<QueueEntry> live) {
        Map<UUID, Boolean> m = new HashMap<>();
        for (QueueEntry e : live) {
            m.computeIfAbsent(e.getVisitId(), id -> visits.findById(id).map(Visit::isUrgent).orElse(false));
        }
        return m;
    }

    /** EWMA of service time over the last {@code ESTIMATE_WINDOW} served entries, floored at the station default. */
    public double meanServiceMinutes(Station station) {
        List<QueueEntry> recent = entries.recentlyServed(station.getId(), props.getQueue().getEstimateWindow());
        double alpha = props.getQueue().getEstimateAlpha();
        Double ewma = null;
        for (int i = recent.size() - 1; i >= 0; i--) {
            QueueEntry e = recent.get(i);
            double m = Math.max(0.5, Duration.between(e.getServedStart(), e.getServedEnd()).toSeconds() / 60.0);
            ewma = ewma == null ? m : alpha * m + (1 - alpha) * ewma;
        }
        return Math.max(station.getDefaultServiceMin(), ewma == null ? station.getDefaultServiceMin() : ewma);
    }

    public int estimateMinutes(Station station, int ahead) {
        return estimateMinutes(station, ahead, null);
    }

    /** With a series on a partitioned station, only the points that call that series count (docs/spec/02 §7, §8.4). */
    public int estimateMinutes(Station station, int ahead, String seriesCode) {
        return estimate(station, ahead, seriesCode).estimateMin();
    }

    /**
     * Blended wait prediction (docs/spec/02 §7.1): the live EWMA estimate weighed against the station's history for the
     * current and next hours; only service points that are OPEN and not on break count (REQ-44), and on a partitioned
     * station only those that call the series.
     */
    public WaitPrediction.Result estimate(Station station, int ahead, String seriesCode) {
        String series = seriesCode != null && numbering.partitioned(station.getId()) ? seriesCode : null;
        long active = activePoints(station.getId(), series);
        double live = meanServiceMinutes(station);
        ZonedDateTime now = ZonedDateTime.now(clock.withZone(props.zone()));
        WaitPrediction.History history = waitProfiles.history(station.getId(), now, ahead * live / Math.max(1, active));
        int today = waitProfiles.todaySamples(station.getId());
        return WaitPrediction.predict(ahead, active, live, today, history, props.getQueue().getPredictionMinSamples());
    }

    /** At an entry's first call: records |predicted at join − actual wait| (qms_prediction_abs_error_minutes). */
    public void recordFirstCall(QueueEntry e, Station station, Instant calledAt) {
        waitProfiles.recordFirstCall(e, station, calledAt);
    }

    /** Service points that can call now: OPEN, not on break (REQ-44) and, with a series, serving it. May be 0. */
    public long activePoints(String stationId, String seriesCode) {
        return stations.servicePoints(stationId).stream()
                .filter(sp -> sp.getStatus() == ServicePoint.Status.OPEN && !sp.isPaused())
                .filter(sp -> seriesCode == null || sp.serves(seriesCode))
                .count();
    }

    /** The prediction a joining entry gets (stored for qms_prediction_abs_error_minutes); the entry need not be saved yet. */
    public int predictAtJoin(QueueEntry joining, Station station) {
        List<QueueEntry> live = new ArrayList<>(entries.liveAtStation(station.getId()));
        live.removeIf(x -> x.getId().equals(joining.getId()));
        live.add(joining);
        return estimate(station, aheadOf(joining, station, orderedEligible(station, live)), joining.getSeriesCode()).estimateMin();
    }

    /** Eligible entries before {@code e} in the order its counters call (its series only on a partitioned station); all of them when {@code e} is not eligible yet. */
    private int aheadOf(QueueEntry e, Station station, List<QueueEntry> ordered) {
        if (numbering.partitioned(station.getId())) {
            List<QueueEntry> same = ordered.stream().filter(x -> e.getSeriesCode().equals(x.getSeriesCode())).toList();
            ordered = numbering.orderingOf(e.getSeriesCode()) == TicketSeries.Ordering.FIFO ? OrderingPolicy.sortedFifo(same, urgentByVisit(same)) : same;
        }
        for (int i = 0; i < ordered.size(); i++) {
            if (ordered.get(i).getId().equals(e.getId())) {
                return i;
            }
        }
        return ordered.size();
    }

    /** Tracker position of a visit's live entry (EV-09 payload). */
    public Optional<QueueViews.Position> positionOf(UUID visitId) {
        List<QueueEntry> live = entries.liveForVisit(visitId);
        if (live.isEmpty()) {
            return Optional.empty();
        }
        // prefer the non-pharmacy live entry while one exists; pharmacy in SCREENING is shown as "being prepared"
        QueueEntry e = live.stream().filter(x -> x.getPharmacyStage() == null).findFirst().orElse(live.get(0));
        Station station = stations.station(e.getStationId());
        List<QueueEntry> ordered = orderedEligible(station, entries.liveAtStation(station.getId()));
        boolean partitioned = numbering.partitioned(station.getId());
        if (partitioned) {
            // counters call by series, so "ahead of you" counts only the same series, in that series' ordering
            List<QueueEntry> same = ordered.stream().filter(x -> e.getSeriesCode().equals(x.getSeriesCode())).toList();
            ordered = numbering.orderingOf(e.getSeriesCode()) == TicketSeries.Ordering.FIFO ? OrderingPolicy.sortedFifo(same, urgentByVisit(same)) : same;
        }
        int idx = -1;
        for (int i = 0; i < ordered.size(); i++) {
            if (ordered.get(i).getId().equals(e.getId())) {
                idx = i;
                break;
            }
        }
        Integer ahead = idx >= 0 ? idx : null;
        WaitPrediction.Result estimate = ahead == null ? null : estimate(station, ahead, partitioned ? e.getSeriesCode() : null);
        String nowCalling = entries.calledAtStation(station.getId()).stream().findFirst().map(QueueEntry::getTicketNo).orElse(null);
        String sp = e.getServicePointId() == null ? null : stations.servicePoint(e.getServicePointId()).getLabel();
        return Optional.of(new QueueViews.Position(ref(station, "ms"), e.getStatus().name(), ahead == null ? null : ahead + 1, ahead,
                estimate == null ? null : estimate.estimateMin(), nowCalling, sp, e.isHeld(), e.getPharmacyStage() == null ? null : e.getPharmacyStage().name(),
                e.isLate(), estimate == null ? null : new QueueViews.EstimateRange(estimate.low(), estimate.high()),
                estimate == null ? null : estimate.source(), estimate == null ? null : estimate.confidence()));
    }

    /** Full station view for staff screens (API-S01). */
    public QueueViews.StationQueue stationQueue(String stationId, String language) {
        Station station = stations.station(stationId);
        List<QueueEntry> live = entries.liveAtStation(stationId);
        Map<UUID, JourneyStep.Status> stepStatus = stepStatuses(live);
        Map<UUID, Boolean> urgent = urgentByVisit(live);
        Instant now = Instant.now(clock);
        List<QueueEntry> ordered = OrderingPolicy.sorted(live.stream().filter(OrderingPolicy.eligible(station, stepStatus, false)).toList(), now, urgent);
        List<QueueEntry> others = live.stream().filter(e -> !ordered.contains(e)).toList();
        List<QueueViews.EntryView> views = new ArrayList<>();
        Map<UUID, Integer> groupSizes = new HashMap<>();
        for (QueueEntry e : ordered) {
            views.add(view(e, station, true, null, urgent.getOrDefault(e.getVisitId(), false), language, now, groupSizes));
        }
        for (QueueEntry e : others) {
            views.add(view(e, station, false, reason(e, station, stepStatus), urgent.getOrDefault(e.getVisitId(), false), language, now, groupSizes));
        }
        int waiting = (int) live.stream().filter(e -> e.getStatus() == QueueEntry.Status.WAITING).count();
        int called = (int) live.stream().filter(e -> e.getStatus() == QueueEntry.Status.CALLED || e.getStatus() == QueueEntry.Status.SERVING).count();
        int noShow = (int) live.stream().filter(e -> e.getStatus() == QueueEntry.Status.NO_SHOW || e.getStatus() == QueueEntry.Status.SKIPPED).count();
        int priority = (int) live.stream().filter(QueueEntry::isPriority).count();
        int done = entries.recentlyServed(stationId, 1000).size();
        List<QueueViews.EntryView> nowCalling = entries.calledAtStation(stationId).stream()
                .map(e -> view(e, station, false, null, urgent.getOrDefault(e.getVisitId(), false), language, now, groupSizes)).toList();
        double occupancy = station.getWaitingCapacity() == 0 ? 0 : (double) entries.countPhysicalPresent(stationId) / station.getWaitingCapacity();
        Map<String, Object> st = new HashMap<>();
        st.put("id", station.getId());
        st.put("name", station.name(language));
        st.put("type", station.getType().name());
        st.put("status", station.getStatus().name());
        st.put("occupancy", Math.round(occupancy * 100) / 100.0);
        st.put("virtual_hold", occupancy >= props.getQueue().getHoldOn());
        if (!ordered.isEmpty()) {
            st.put("expected_wait", expectedWait(station, ordered.size() - 1)); // the last person in the queue (call panel)
        }
        return new QueueViews.StationQueue(st, new QueueViews.Counts(waiting, called, done, noShow, priority), views, nowCalling, now);
    }

    /** Expected wait {@code ahead} places back, over the whole station (every open point not on break). */
    public QueueViews.ExpectedWait expectedWait(Station station, int ahead) {
        WaitPrediction.Result r = estimate(station, ahead, null);
        return new QueueViews.ExpectedWait(ahead, r.estimateMin(), new QueueViews.EstimateRange(r.low(), r.high()), r.source(), r.confidence(),
                activePoints(station.getId(), null));
    }

    private String reason(QueueEntry e, Station station, Map<UUID, JourneyStep.Status> stepStatus) {
        if (e.getStatus() != QueueEntry.Status.WAITING) {
            return e.getStatus().name();
        }
        if (station.getType() == Station.Type.PHARMACY && e.getPharmacyStage() != QueueEntry.PharmacyStage.READY) {
            return "PHARMACY_" + e.getPharmacyStage();
        }
        if (stepStatus.getOrDefault(e.getStepId(), JourneyStep.Status.PLANNED) != JourneyStep.Status.ACTIVE) {
            return "WAITING_FOR_PREVIOUS_STATION";
        }
        if (station.isArrivalRequired() && e.getArrivedAt() == null) {
            return "NOT_ARRIVED";
        }
        if (e.isHeld()) {
            return "VIRTUAL_HOLD";
        }
        return station.isOpen() ? null : "STATION_" + station.getStatus();
    }

    public QueueViews.EntryView view(QueueEntry e, Station station, boolean eligible, String reason, boolean urgent, String language, Instant now) {
        return view(e, station, eligible, reason, urgent, language, now, new HashMap<>());
    }

    /** {@code groupSizes} memoises the family-group sizes across the rows of one view (one count per group, REQ-62). */
    QueueViews.EntryView view(QueueEntry e, Station station, boolean eligible, String reason, boolean urgent, String language, Instant now,
                              Map<UUID, Integer> groupSizes) {
        Visit v = visits.findById(e.getVisitId()).orElse(null);
        PatientRef patient = v == null ? null : visitService.patientOf(v);
        String category = v == null ? "STANDARD" : v.getPriorityCategory();
        List<QueueViews.StepView> journey = v == null ? List.of() : journeyView(v.getId(), language);
        Instant apptAt = appointmentAt(e.getStepId());
        QueueViews.ServicePointRef sp = e.getServicePointId() == null ? null : spRef(stations.servicePoint(e.getServicePointId()));
        int waitingMin = (int) Duration.between(e.getJoinedAt(), now).toMinutes();
        return new QueueViews.EntryView(e.getId(), e.getTicketNo(), e.getSeriesCode(), e.getStatus().name(), eligible, reason, category, urgent || e.isUrgentCategory(),
                e.getCallCount(), waitingMin, e.getJoinedAt(), apptAt, e.getPharmacyStage() == null ? null : e.getPharmacyStage().name(),
                e.getPresence().name(), patient, sp, journey, e.getLastCalledAt(), e.getVisitId(), e.getArrivedAt(), e.getOnMyWayAt(), e.isHeld(),
                e.isLate(), e.getLateMin(), e.getRequeueCount(), v == null || v.getGroupId() == null ? null : groupSizes.computeIfAbsent(v.getGroupId(), visits::countByGroupId));
    }

    /** The appointment time behind a journey step, if the step came from an appointment. */
    Instant appointmentAt(UUID stepId) {
        return steps.findById(stepId).map(JourneyStep::getAppointmentId).flatMap(appointments::findById).map(Appointment::getScheduledAt).orElse(null);
    }

    public List<QueueViews.StepView> journeyView(UUID visitId, String language) {
        Map<String, Station> byId = stations.stations().stream().collect(Collectors.toMap(Station::getId, Function.identity()));
        return steps.findByVisitIdOrderBySeqAsc(visitId).stream().map(s -> {
            Station st = byId.get(s.getStationId());
            Instant apptAt = s.getAppointmentId() == null ? null : appointments.findById(s.getAppointmentId()).map(Appointment::getScheduledAt).orElse(null);
            String hint = switch (s.getStatus()) {
                case ACTIVE -> st != null && st.getType() == Station.Type.PHARMACY ? "after_doctor" : "go_now";
                case PLANNED, READY -> "next";
                default -> null;
            };
            return new QueueViews.StepView(s.getSeq(), st == null ? new QueueViews.StationRef(s.getStationId(), s.getStationId(), null) : ref(st, language),
                    s.getStatus().name(), hint, apptAt, s.getStartedAt(), s.getEndedAt(), entries.findByStepId(s.getId()).map(QueueEntry::getArrivedAt).orElse(null));
        }).toList();
    }

    /** Station ref by id, or a bare ref when the station is unknown. */
    public QueueViews.StationRef stationRef(String stationId, String language) {
        return stations.stations().stream().filter(s -> s.getId().equals(stationId)).findFirst().map(s -> ref(s, language))
                .orElse(new QueueViews.StationRef(stationId, stationId, null));
    }

    public static QueueViews.StationRef ref(Station s, String language) {
        return new QueueViews.StationRef(s.getId(), s.name(language), s.getType().name(), s.getNameEn());
    }

    public static QueueViews.ServicePointRef spRef(ServicePoint sp) {
        return new QueueViews.ServicePointRef(sp.getId(), sp.getLabel());
    }

    public Optional<QueueEntry> entry(UUID id) {
        return entries.findById(id);
    }

    public List<QueueEntry> liveForVisit(UUID visitId) {
        return entries.liveForVisit(visitId);
    }
}
