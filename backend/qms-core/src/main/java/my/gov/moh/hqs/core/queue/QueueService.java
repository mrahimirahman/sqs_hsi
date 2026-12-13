package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.PriorityCategory;
import my.gov.moh.hqs.core.admin.SeriesSelector;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.admin.ServicePoint;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.outbox.DomainEvent;
import my.gov.moh.hqs.core.shared.outbox.EventTypes;
import my.gov.moh.hqs.core.shared.outbox.OutboxPublisher;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.JourneyStep;
import my.gov.moh.hqs.core.visit.PatientToken;
import my.gov.moh.hqs.core.visit.TokenService;
import my.gov.moh.hqs.core.visit.Visit;
import my.gov.moh.hqs.core.visit.VisitEvents;
import my.gov.moh.hqs.core.visit.VisitRepositories;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

/** Entry creation and the staff commands (docs/spec/02 §6). Every command audits and publishes outbox events. */
@Service
public class QueueService {

    private final QueueRepositories.Entries entries;
    private final QueueRepositories.CallEvents callEvents;
    private final QueueQueries queries;
    private final TicketAllocator tickets;
    private final VisitService visitService;
    private final VisitRepositories.JourneySteps steps;
    private final StationService stations;
    private final NumberingService numbering;
    private final OutboxPublisher outbox;
    private final AuditService audit;
    private final HqsProperties props;
    private final Clock clock;
    private final org.springframework.transaction.support.TransactionTemplate sweepTx;
    private final my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks;
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(QueueService.class);
    private final TokenService tokens;
    private final ApplicationEventPublisher events;

    public QueueService(QueueRepositories.Entries entries, QueueRepositories.CallEvents callEvents, QueueQueries queries, TicketAllocator tickets,
                        VisitService visitService, VisitRepositories.JourneySteps steps, StationService stations, NumberingService numbering, OutboxPublisher outbox,
                        AuditService audit, HqsProperties props, Clock clock, TokenService tokens, ApplicationEventPublisher events,
                        org.springframework.transaction.PlatformTransactionManager txManager, my.gov.moh.hqs.core.shared.config.AdvisoryLocks locks) {
        this.sweepTx = new org.springframework.transaction.support.TransactionTemplate(txManager);
        this.locks = locks;
        this.entries = entries;
        this.callEvents = callEvents;
        this.queries = queries;
        this.tickets = tickets;
        this.visitService = visitService;
        this.steps = steps;
        this.stations = stations;
        this.numbering = numbering;
        this.outbox = outbox;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
        this.tokens = tokens;
        this.events = events;
    }

    // ---- entry creation (journey → queue) ------------------------------------------------------------------

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onStepActivated(VisitEvents.StepActivated e) {
        Instant now = Instant.now(clock);
        Optional<QueueEntry> existing = entries.findByStepId(e.stepId());
        if (existing.isPresent()) {
            publishQueueUpdated(e.stationId(), e.visitId());
            return;
        }
        Visit v = visitService.get(e.visitId());
        Map<String, PriorityCategory> cats = stations.priorityCategories();
        PriorityCategory cat = cats.getOrDefault(v.getPriorityCategory(), cats.get("STANDARD"));
        String category = cat == null ? "STANDARD" : cat.code();
        BigDecimal weight = cat == null ? BigDecimal.valueOf(props.getQueue().getWeightStandard()) : cat.getWeight();
        Station station = stations.station(e.stationId());
        String ticket = v.getTicketNo();
        String seriesCode = v.getSeriesCode();
        // A location with its own numbering (e.g. a separate dental registration) issues its own number at its stations,
        // while the Visit ID stays the first number (docs/spec/02 §8.3).
        IssuingLocation own = numbering.location(station.getLocationCode()).filter(IssuingLocation::isOwnNumbering).filter(IssuingLocation::isActive).orElse(null);
        if (own != null && !own.code().equals(v.getIssuingLocation())) {
            SeriesSelector.Choice c = numbering.choose(own.code(), category, station);
            TicketSeries s = c.isRedirect() || c.series() == null ? numbering.seriesOrFallback(null) : c.series();
            ticket = tickets.allocate(v.getFacilityCode(), v.getServiceDate(), s);
            seriesCode = s.code();
            visitService.assignTicketIfAbsent(v.getId(), ticket, seriesCode);
        } else if (ticket == null || stations.facility().getTicketScope() == my.gov.moh.hqs.core.admin.Facility.TicketScope.STATION) {
            TicketSeries s = seriesCode != null ? numbering.seriesOrFallback(seriesCode) : chooseForStation(category, station);
            ticket = tickets.allocate(v.getFacilityCode(), v.getServiceDate(), s);
            seriesCode = s.code();
            visitService.assignTicketIfAbsent(v.getId(), ticket, seriesCode);
        } else if (seriesCode == null) {
            seriesCode = ticket.replaceAll("[0-9]+$", "");
        }
        QueueEntry.PharmacyStage stage = e.initialPharmacyStage() == null ? null : QueueEntry.PharmacyStage.valueOf(e.initialPharmacyStage());
        QueueEntry entry = new QueueEntry(v.getId(), e.stepId(), e.stationId(), ticket, seriesCode, category, weight,
                QueueEntry.Presence.valueOf(v.getPresence().name()), stage, now);
        if (station.getType() == Station.Type.REGISTRATION && v.getPresence() == Visit.Presence.PHYSICAL) {
            entry.arrive(now); // checked in at registration: the patient is standing there
        }
        // late arrival rule (docs/spec/02 §6): the check-in time against this step's appointment
        applyLateRule(entry, station, v.getOpenedAt() != null ? v.getOpenedAt() : now, now);
        entry.setPredictedWaitMin(queries.predictAtJoin(entry, station)); // for qms_prediction_abs_error_minutes (docs/spec/02 §7.1)
        entries.save(entry);
        publishQueueUpdated(e.stationId(), v.getId());
        publishPosition(v.getId());
        rebalanceHold(station);
    }

    /** A visit without a series yet (e.g. checked in by the HIS): the default location's rules for this station's department. */
    private TicketSeries chooseForStation(String category, Station station) {
        SeriesSelector.Choice c = numbering.choose(null, category, station);
        return c.isRedirect() || c.series() == null ? numbering.seriesOrFallback(null) : c.series();
    }

    // ---- staff commands ------------------------------------------------------------------------------------

    /**
     * API-S21, EC-23: the counter changes a visit's priority category, typically to STANDARD when the patient cannot show
     * the OKU card, pensioner card or donor book. The number and series stay (INV-6); WAITING entries take the new weight
     * so the clinic order is fair from now on; entries already called or served are not touched. Audited with the reason.
     */
    @Transactional
    public Visit changeCategory(UUID visitId, String category, String reason, Actor actor) {
        Instant now = Instant.now(clock);
        Visit v = visitService.get(visitId);
        if (v.isTerminal()) {
            throw ApiException.conflict("STATE_CONFLICT", "The visit is already closed");
        }
        String code = category == null ? "STANDARD" : category.trim().toUpperCase();
        Map<String, PriorityCategory> cats = stations.priorityCategories();
        PriorityCategory cat = cats.get(code);
        if (cat == null && !"STANDARD".equals(code)) {
            throw ApiException.validation("Unknown or inactive priority category " + code);
        }
        if (reason == null || reason.isBlank()) {
            throw ApiException.validation("reason is required, e.g. NO_CARD");
        }
        List<QueueEntry> live = entries.liveForVisit(visitId);
        if (!actor.hasRole("ADMIN") && live.stream().noneMatch(e -> actor.mayOperate(e.getStationId()))) {
            throw ApiException.forbidden("Not allowed to change this visit");
        }
        String before = v.getPriorityCategory();
        visitService.changeCategory(visitId, code, now);
        BigDecimal weight = cat == null ? BigDecimal.valueOf(props.getQueue().getWeightStandard()) : cat.getWeight();
        for (QueueEntry e : live) {
            if (e.getStatus() == QueueEntry.Status.WAITING) {
                e.reweigh(code, e.isLate() ? standardWeight() : weight, now); // a late patient stays at standard weight
            }
        }
        audit.record(actor, "visit.category_change", "visit", visitId.toString(), Map.of("category", String.valueOf(before)),
                Map.of("category", code, "reason", reason.trim(), "ticket", String.valueOf(v.getTicketNo())));
        live.stream().map(QueueEntry::getStationId).distinct().forEach(st -> publishQueueUpdated(st, visitId));
        publishPosition(visitId);
        return visitService.get(visitId);
    }

    @Transactional
    public Optional<QueueEntry> callNext(String servicePointId, Actor actor) {
        Instant now = Instant.now(clock);
        // lock the room first: a double click or two devices on one room wait here, then see it busy (no two CALLED)
        ServicePoint sp = stations.lockServicePoint(servicePointId);
        Station station = stations.station(sp.getStationId());
        requireOperator(actor, station.getId());
        if (sp.getStatus() != ServicePoint.Status.OPEN) {
            throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "STATION_CLOSED", "Service point is closed");
        }
        if (sp.isPaused()) {
            throw ApiException.conflict("SERVICE_POINT_PAUSED", sp.getLabel() + " is on break; resume it first");
        }
        Optional<QueueEntry> current = entries.currentAtServicePoint(servicePointId);
        if (current.isPresent()) {
            throw ApiException.conflict("SERVICE_POINT_BUSY", "Finish or skip " + current.get().getTicketNo() + " first");
        }
        List<QueueEntry> locked = entries.lockWaiting(station.getId());
        List<QueueEntry> ordered = queries.orderedEligibleFor(station, locked, sp); // only this point's series (docs/spec/02 §8.4)
        if (ordered.isEmpty()) {
            return Optional.empty();
        }
        QueueEntry next = ordered.get(0);
        next.call(servicePointId, now);
        sp.occupy(next.getId(), actor.effectiveUser());
        visitService.markInProgress(next.getVisitId());
        callEvents.save(new CallEvent(next, CallEvent.Type.CALL, actor.effectiveUser(), actor.actingLocation(), now, null));
        queries.recordFirstCall(next, station, now);
        audit.record(actor, "queue.call_next", "entry", next.getId().toString(), null, Map.of("ticket", next.getTicketNo(), "service_point", servicePointId));
        announce(next, sp, station, EventTypes.ENTRY_CALLED);
        publishQueueUpdated(station.getId(), next.getVisitId());
        evaluateFiveLeft(station, ordered.subList(1, ordered.size()));
        rebalanceHold(station);
        return Optional.of(next);
    }

    /**
     * API-S23: the room or counter goes on break ("Rehat"). Refused while a patient is called or being served there
     * (finish or skip first), so the door never shows a number and "Rehat" together. Pausing a paused point changes nothing.
     */
    @Transactional
    public ServicePoint pause(String servicePointId, String reason, Actor actor) {
        Instant now = Instant.now(clock).truncatedTo(java.time.temporal.ChronoUnit.MICROS); // as stored, so a repeat answers the same time
        ServicePoint sp = stations.servicePoint(servicePointId);
        requireOperator(actor, sp.getStationId());
        if (reason != null && reason.trim().length() > 120) {
            throw ApiException.validation("reason is at most 120 characters");
        }
        if (sp.isPaused()) {
            return sp;
        }
        Optional<QueueEntry> current = entries.currentAtServicePoint(servicePointId);
        if (current.isPresent()) {
            throw ApiException.conflict("SERVICE_POINT_BUSY", "Finish or skip " + current.get().getTicketNo() + " first");
        }
        sp.pause(actor.effectiveUser(), reason, now);
        Map<String, Object> after = new HashMap<>();
        after.put("paused_at", now.toString());
        if (sp.getPauseReason() != null) {
            after.put("reason", sp.getPauseReason());
        }
        audit.record(actor, "service_point.pause", "service_point", sp.getId(), null, after);
        publishPause(sp, EventTypes.SERVICE_POINT_PAUSED, now);
        return sp;
    }

    /** API-S24: the break ends; call-next works again. Resuming a point that is not paused changes nothing. */
    @Transactional
    public ServicePoint resume(String servicePointId, Actor actor) {
        Instant now = Instant.now(clock);
        ServicePoint sp = stations.servicePoint(servicePointId);
        requireOperator(actor, sp.getStationId());
        Instant pausedAt = sp.getPausedAt();
        if (!sp.resume()) {
            return sp;
        }
        audit.record(actor, "service_point.resume", "service_point", sp.getId(), Map.of("paused_at", String.valueOf(pausedAt)), null);
        publishPause(sp, EventTypes.SERVICE_POINT_RESUMED, now);
        return sp;
    }

    /** EV-15/EV-16 to the station's staff stream and the room's door (no staff id: the door is public). */
    private void publishPause(ServicePoint sp, String type, Instant now) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("station_id", sp.getStationId());
        payload.put("service_point", Map.of("id", sp.getId(), "label", sp.getLabel()));
        payload.put("paused", sp.isPaused());
        payload.put("paused_at", sp.getPausedAt() == null ? null : sp.getPausedAt().toString());
        payload.put("reason", sp.getPauseReason());
        payload.put("at", now.toString());
        outbox.publish(DomainEvent.of(type, "service_point", sp.getId(), payload).at(sp.getStationId(), sp.getId(), null));
    }

    /**
     * API-S04. A recall beyond {@code MAX_CALLS} turns the entry into NO_SHOW (spec/02 §5) and answers 409
     * {@code MAX_CALLS_REACHED}: that state change must survive the exception, hence {@code noRollbackFor}.
     * Recalling a NO_SHOW entry is the explicit staff reinstate and is not subject to the limit.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public QueueEntry recall(UUID entryId, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        Station station = stations.station(e.getStationId());
        requireOperator(actor, station.getId());
        boolean reinstating = e.getStatus() == QueueEntry.Status.NO_SHOW;
        if (!reinstating && e.getStatus() != QueueEntry.Status.CALLED && e.getStatus() != QueueEntry.Status.SKIPPED) {
            throw ApiException.conflict("STATE_CONFLICT", "Only called, skipped or no-show entries can be recalled");
        }
        if (!reinstating && e.getCallCount() >= props.getQueue().getMaxCalls() && !actor.hasRole("ADMIN")) {
            e.noShow(now);
            callEvents.save(new CallEvent(e, CallEvent.Type.NO_SHOW, actor.effectiveUser(), actor.actingLocation(), now, "MAX_CALLS"));
            releaseServicePoint(e);
            audit.record(actor, "queue.no_show", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo(), "reason", "MAX_CALLS"));
            publishNoShow(e, station);
            throw ApiException.conflict("MAX_CALLS_REACHED", "Already called " + e.getCallCount() + " times; marked no-show");
        }
        ServicePoint sp = stations.servicePoint(e.getServicePointId() != null ? e.getServicePointId() : requireLocation(actor));
        if (reinstating) {
            e.reinstate(now);
            callEvents.save(new CallEvent(e, CallEvent.Type.REINSTATE, actor.effectiveUser(), actor.actingLocation(), now, null));
        }
        e.call(sp.getId(), now);
        sp.occupy(e.getId(), actor.effectiveUser());
        callEvents.save(new CallEvent(e, CallEvent.Type.RECALL, actor.effectiveUser(), actor.actingLocation(), now, null));
        audit.record(actor, "queue.recall", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo(), "call_count", e.getCallCount()));
        announce(e, sp, station, EventTypes.ENTRY_RECALLED);
        publishQueueUpdated(station.getId(), e.getVisitId());
        return e;
    }

    @Transactional
    public QueueEntry skip(UUID entryId, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        requireState(e, QueueEntry.Status.CALLED);
        requireOperator(actor, e.getStationId());
        e.skip(now);
        releaseServicePoint(e);
        callEvents.save(new CallEvent(e, CallEvent.Type.SKIP, actor.effectiveUser(), actor.actingLocation(), now, null));
        audit.record(actor, "queue.skip", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo()));
        outbox.publish(DomainEvent.of(EventTypes.ENTRY_SKIPPED, "entry", e.getId().toString(), basePayload(e)).at(e.getStationId(), e.getServicePointId(), e.getVisitId()));
        publishQueueUpdated(e.getStationId(), e.getVisitId());
        return e;
    }

    @Transactional
    public QueueEntry noShow(UUID entryId, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        if (e.getStatus() != QueueEntry.Status.CALLED && e.getStatus() != QueueEntry.Status.SKIPPED) {
            throw ApiException.conflict("STATE_CONFLICT", "Only called or skipped entries can be marked no-show");
        }
        requireOperator(actor, e.getStationId());
        e.noShow(now);
        releaseServicePoint(e);
        callEvents.save(new CallEvent(e, CallEvent.Type.NO_SHOW, actor.effectiveUser(), actor.actingLocation(), now, null));
        audit.record(actor, "queue.no_show", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo()));
        publishNoShow(e, stations.station(e.getStationId()));
        return e;
    }

    @Transactional
    public QueueEntry serveStart(UUID entryId, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        requireState(e, QueueEntry.Status.CALLED);
        requireOperator(actor, e.getStationId());
        e.serveStart(now);
        callEvents.save(new CallEvent(e, CallEvent.Type.SERVE_START, actor.effectiveUser(), actor.actingLocation(), now, null));
        audit.record(actor, "queue.serve_start", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo()));
        outbox.publish(DomainEvent.of(EventTypes.ENTRY_SERVING, "entry", e.getId().toString(), basePayload(e)).at(e.getStationId(), e.getServicePointId(), e.getVisitId()));
        return e;
    }

    @Transactional
    public QueueEntry serveComplete(UUID entryId, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        if (e.getStatus() != QueueEntry.Status.SERVING && e.getStatus() != QueueEntry.Status.CALLED) {
            throw ApiException.conflict("STATE_CONFLICT", "Only called or serving entries can be completed");
        }
        requireOperator(actor, e.getStationId());
        if (e.getStatus() == QueueEntry.Status.CALLED) {
            ServicePoint sp = e.getServicePointId() == null ? null : stations.servicePoint(e.getServicePointId());
            if (sp != null && !sp.isImplicitServeStart()) {
                throw ApiException.conflict("STATE_CONFLICT", "Start serving before completing at this counter");
            }
            e.serveStart(e.getLastCalledAt() != null ? e.getLastCalledAt() : now);
            callEvents.save(new CallEvent(e, CallEvent.Type.SERVE_START, actor.effectiveUser(), actor.actingLocation(), e.getServedStart(), "implicit"));
        }
        e.done(now);
        releaseServicePoint(e);
        callEvents.save(new CallEvent(e, CallEvent.Type.SERVE_END, actor.effectiveUser(), actor.actingLocation(), now, null));
        audit.record(actor, "queue.serve_complete", "entry", e.getId().toString(), null, Map.of("ticket", e.getTicketNo()));
        Map<String, Object> payload = basePayload(e);
        payload.put("visit_id", e.getVisitId().toString()); // MSG-11: the HIS-side qms_visit_link row is keyed by the QMS visit id
        payload.put("step_id", e.getStepId().toString());
        payload.put("called_at", String.valueOf(e.getLastCalledAt()));
        payload.put("serve_start", String.valueOf(e.getServedStart()));
        payload.put("serve_end", String.valueOf(e.getServedEnd()));
        outbox.publish(DomainEvent.of(EventTypes.VISIT_STEP_COMPLETED, "visit", e.getVisitId().toString(), payload).at(e.getStationId(), e.getServicePointId(), e.getVisitId()));
        // the journey module advances on this event, in this transaction
        outbox.publish(DomainEvent.of(EventTypes.ENTRY_DONE, "entry", e.getId().toString(), payload).at(e.getStationId(), e.getServicePointId(), e.getVisitId()));
        publishQueueUpdated(e.getStationId(), e.getVisitId());
        return e;
    }

    @Transactional
    public QueueEntry setPharmacyStage(UUID entryId, QueueEntry.PharmacyStage stage, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        Station station = stations.station(e.getStationId());
        if (station.getType() != Station.Type.PHARMACY) {
            throw ApiException.conflict("STATE_CONFLICT", "Not a pharmacy entry");
        }
        if (e.getStatus() != QueueEntry.Status.WAITING) {
            throw ApiException.conflict("STATE_CONFLICT", "Stage can change only while waiting");
        }
        requireOperator(actor, station.getId());
        QueueEntry.PharmacyStage before = e.getPharmacyStage();
        e.setPharmacyStage(stage, now);
        audit.record(actor, "pharmacy.stage", "entry", e.getId().toString(), Map.of("stage", String.valueOf(before)), Map.of("stage", stage.name()));
        Map<String, Object> payload = basePayload(e);
        payload.put("stage", stage.name());
        outbox.publish(DomainEvent.of(EventTypes.PHARMACY_STAGE, "entry", e.getId().toString(), payload).at(station.getId(), null, e.getVisitId()));
        publishQueueUpdated(station.getId(), e.getVisitId());
        publishPosition(e.getVisitId());
        return e;
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    // ---- arrival at a station (REQ-43) ---------------------------------------------------------------------

    public record Arrival(QueueEntry entry, boolean firstArrival) {
    }

    /**
     * The ticket QR (or a typed ticket number) scanned at a station's counter: records the arrival on the station's
     * live entry for that visit. Idempotent: a later scan keeps the first time (docs/spec/02 §9).
     */
    @Transactional
    public Arrival arrive(String stationId, String rawCode, Actor actor, String language) {
        requireOperator(actor, stationId);
        Station station = stations.station(stationId);
        ArrivalCode code = ArrivalCode.parse(rawCode);
        Instant now = Instant.now(clock);
        QueueEntry entry = switch (code.kind()) {
            case TOKEN -> entryForToken(code.value(), station, language);
            case TICKET -> entries.liveAtStation(stationId).stream().filter(e -> e.getTicketNo().equalsIgnoreCase(code.value())).findFirst()
                    .orElseThrow(() -> ApiException.notFound("ticket " + code.value() + " at " + station.name(language)));
        };
        boolean first = entry.arrive(now);
        if (first) {
            if (station.isArrivalRequired()) {
                // where the counter scan admits the patient to the callable queue, lateness is judged at the scan
                applyLateRule(entry, station, now, now);
            }
            entries.save(entry);
            audit.record(actor, "queue.arrive", "entry", entry.getId().toString(), null,
                    Map.of("ticket", entry.getTicketNo(), "station", stationId, "via", code.kind().name()));
            Map<String, Object> payload = basePayload(entry);
            payload.put("arrived_at", now.toString());
            outbox.publish(DomainEvent.of(EventTypes.ENTRY_ARRIVED, "entry", entry.getId().toString(), payload).at(stationId, null, entry.getVisitId()));
            publishQueueUpdated(stationId, entry.getVisitId());
        }
        return new Arrival(entry, first);
    }

    /** The visit behind a tracker token, and its live entry at this station; otherwise where the patient is expected. */
    private QueueEntry entryForToken(String raw, Station station, String language) {
        PatientToken token;
        try {
            token = tokens.resolve(raw);
        } catch (ApiException e) {
            if ("UNAUTHENTICATED".equals(e.getCode())) {
                throw ApiException.notFound("queue code");
            }
            throw e;
        }
        if (token.isCompanion()) {
            // a companion link only follows the ticket; the patient's own QR admits them
            throw ApiException.forbidden("This is a companion link; scan the patient's own ticket or tracker QR");
        }
        if (token.getScope() != PatientToken.Scope.VISIT || token.getVisitId() == null) {
            throw ApiException.conflict("NOT_CHECKED_IN", "This is an appointment code; the patient has not checked in yet");
        }
        List<QueueEntry> live = entries.liveForVisit(token.getVisitId());
        Optional<QueueEntry> here = live.stream().filter(e -> e.getStationId().equals(station.getId())).findFirst();
        if (here.isPresent()) {
            return here.get();
        }
        if (live.isEmpty()) {
            throw ApiException.conflict("VISIT_COMPLETED", "This visit has no open queue today");
        }
        String expected = live.stream().map(e -> stations.station(e.getStationId()).name(language)).distinct().collect(Collectors.joining(", "));
        throw ApiException.conflict("NOT_AT_STATION", "en".equalsIgnoreCase(language)
                ? "Expected at " + expected + ", not at " + station.name(language)
                : "Dijangka di " + expected + ", bukan di " + station.name(language));
    }

    private QueueEntry load(UUID entryId) {
        return entries.findById(entryId).orElseThrow(() -> ApiException.notFound("entry"));
    }

    private void requireState(QueueEntry e, QueueEntry.Status expected) {
        if (e.getStatus() != expected) {
            throw ApiException.conflict("STATE_CONFLICT", "Entry is " + e.getStatus() + ", expected " + expected);
        }
    }

    private void requireOperator(Actor actor, String stationId) {
        if (!actor.mayOperate(stationId)) {
            throw ApiException.forbidden("Not allowed to operate station " + stationId);
        }
    }

    private String requireLocation(Actor actor) {
        if (actor.actingLocation() == null) {
            throw ApiException.validation("A service point is required to recall this entry");
        }
        return actor.actingLocation();
    }

    private void releaseServicePoint(QueueEntry e) {
        if (e.getServicePointId() != null) {
            ServicePoint sp = stations.servicePoint(e.getServicePointId());
            if (e.getId().equals(sp.getCurrentEntryId())) {
                sp.release();
            }
        }
        rebalanceHold(stations.station(e.getStationId())); // a seat may have freed up for a held virtual patient
    }

    private Map<String, Object> basePayload(QueueEntry e) {
        Map<String, Object> p = new HashMap<>();
        p.put("entry_id", e.getId().toString());
        p.put("ticket", e.getTicketNo());
        p.put("station_id", e.getStationId());
        p.put("status", e.getStatus().name());
        p.put("call_count", e.getCallCount());
        p.put("at", Instant.now(clock).toString());
        if (e.getServicePointId() != null) {
            ServicePoint sp = stations.servicePoint(e.getServicePointId());
            p.put("service_point", Map.of("id", sp.getId(), "label", sp.getLabel()));
        }
        return p;
    }

    private void announce(QueueEntry e, ServicePoint sp, Station station, String type) {
        Map<String, Object> payload = basePayload(e);
        outbox.publish(DomainEvent.of(type, "entry", e.getId().toString(), payload).at(station.getId(), sp.getId(), e.getVisitId()));
        Map<String, Object> announce = new HashMap<>();
        announce.put("ticket", e.getTicketNo());
        announce.put("service_point_label", sp.getLabel());
        announce.put("station_id", station.getId());
        announce.put("station_name", Map.of("ms", station.getNameBm(), "en", station.getNameEn()));
        announce.put("priority", e.isPriority());
        announce.put("series", e.getSeriesCode());
        numbering.series(e.getSeriesCode()).ifPresent(s -> {
            announce.put("series_name", Map.of("ms", s.getNameBm(), "en", s.getNameEn()));
            if (s.getCountersBm() != null && s.getCountersEn() != null) {
                announce.put("counters", Map.of("ms", s.getCountersBm(), "en", s.getCountersEn()));
            }
        });
        announce.put("clip_ids", List.of());
        outbox.publish(DomainEvent.of(EventTypes.DISPLAY_ANNOUNCE, "entry", e.getId().toString(), announce).at(station.getId(), sp.getId(), null));
        Map<String, Object> tracker = new HashMap<>();
        tracker.put("ticket", e.getTicketNo());
        tracker.put("service_point_label", sp.getLabel());
        tracker.put("station_name", Map.of("ms", station.getNameBm(), "en", station.getNameEn()));
        outbox.publish(DomainEvent.of(EventTypes.TRACKER_CALLED, "visit", e.getVisitId().toString(), tracker).at(null, null, e.getVisitId()));
    }

    private void publishNoShow(QueueEntry e, Station station) {
        outbox.publish(DomainEvent.of(EventTypes.ENTRY_NO_SHOW, "entry", e.getId().toString(), basePayload(e)).at(station.getId(), e.getServicePointId(), e.getVisitId()));
        publishQueueUpdated(station.getId(), e.getVisitId());
        publishPosition(e.getVisitId());
    }

    private void publishQueueUpdated(String stationId, UUID visitId) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("station_id", stationId);
        payload.put("waiting", entries.countWaiting(stationId));
        payload.put("at", Instant.now(clock).toString());
        outbox.publish(DomainEvent.of(EventTypes.QUEUE_UPDATED, "station", stationId, payload).at(stationId, null, null));
        if (visitId != null) {
            publishPosition(visitId);
        }
    }

    private void publishPosition(UUID visitId) {
        queries.positionOf(visitId).ifPresent(pos -> {
            Map<String, Object> payload = new HashMap<>();
            payload.put("station", Map.of("id", pos.station().id(), "name", pos.station().name()));
            payload.put("entry_status", pos.entryStatus());
            payload.put("ahead", pos.ahead());
            payload.put("estimate_min", pos.estimateMin());
            if (pos.estimateRange() != null) {
                payload.put("estimate_range", Map.of("low", pos.estimateRange().low(), "high", pos.estimateRange().high()));
                payload.put("estimate_source", pos.estimateSource());
                payload.put("estimate_confidence", pos.estimateConfidence());
            }
            payload.put("now_calling", pos.nowCalling());
            payload.put("held", pos.held());
            payload.put("late", pos.late());
            payload.put("pharmacy_stage", pos.pharmacyStage());
            outbox.publish(DomainEvent.of(EventTypes.TRACKER_POSITION, "visit", visitId.toString(), payload).at(null, null, visitId));
        });
    }

    /** FIVE_LEFT fires once per entry when at most {@code FIVE_LEFT_THRESHOLD} eligible entries are ahead (docs/spec/02 §5). */
    private void evaluateFiveLeft(Station station, List<QueueEntry> orderedRemaining) {
        int threshold = props.getQueue().getFiveLeftThreshold();
        for (int i = 0; i < orderedRemaining.size() && i <= threshold; i++) {
            QueueEntry e = orderedRemaining.get(i);
            if (!e.isFiveLeftSent() && !e.isHeld()) {
                e.markFiveLeftSent();
                Map<String, Object> payload = basePayload(e);
                payload.put("ahead", i);
                payload.put("estimate_min", queries.estimateMinutes(station, i));
                payload.put("station_name", Map.of("ms", station.getNameBm(), "en", station.getNameEn()));
                outbox.publish(DomainEvent.of(EventTypes.FIVE_LEFT, "visit", e.getVisitId().toString(), payload).at(station.getId(), null, e.getVisitId()));
            }
        }
    }

    /** Steps the journey engine marks DONE should keep the live entry consistent; nothing to do in the skeleton. */
    public boolean hasLiveEntry(JourneyStep step) {
        return entries.findByStepId(step.getId()).map(QueueEntry::isLive).orElse(false);
    }

    // ---- staff operations (API-S09, API-S10) and patient presence (API-P05, API-P06) --------------------------

    /**
     * API-S09, EC-08: the entry leaves this station as TRANSFERRED; the journey module ends its step and activates a
     * STAFF step at the target, whose entry the listener above creates in this transaction. With "keep position" the
     * new entry carries the original joining time; otherwise it joins at the end.
     */
    @Transactional
    public QueueEntry transfer(UUID entryId, String targetStationId, boolean keepPosition, Actor actor) {
        Instant now = Instant.now(clock);
        QueueEntry e = load(entryId);
        if (e.getStatus() == QueueEntry.Status.SERVING || !e.isLive()) {
            throw ApiException.conflict("STATE_CONFLICT", "Only waiting, called, skipped or no-show entries can be transferred");
        }
        requireOperator(actor, e.getStationId());
        Station target = stations.station(targetStationId);
        if (target.getId().equals(e.getStationId())) {
            throw ApiException.validation("The entry is already at " + targetStationId);
        }
        if (!target.isOpen()) {
            throw ApiException.conflict("STATION_CLOSED", "Station " + targetStationId + " is closed");
        }
        releaseServicePoint(e);
        events.publishEvent(new VisitEvents.TransferRequested(e.getVisitId(), e.getStepId(), target.getId()));
        QueueEntry created = entries.liveAtStation(target.getId()).stream()
                .filter(x -> x.getVisitId().equals(e.getVisitId()) && x.getStatus() == QueueEntry.Status.WAITING)
                .reduce((first, second) -> second)
                .orElseThrow(() -> new IllegalStateException("transfer created no entry at " + targetStationId));
        if (keepPosition) {
            created.keepPosition(e.getJoinedAt(), now);
        }
        e.transferTo(created.getId(), now);
        callEvents.save(new CallEvent(e, CallEvent.Type.TRANSFER, actor.effectiveUser(), actor.actingLocation(), now, target.getId()));
        audit.record(actor, "queue.transfer", "entry", e.getId().toString(), Map.of("station", e.getStationId()),
                Map.of("station", target.getId(), "new_entry", created.getId().toString(), "keep_position", keepPosition, "ticket", e.getTicketNo()));
        publishQueueUpdated(e.getStationId(), null);
        publishQueueUpdated(target.getId(), e.getVisitId());
        rebalanceHold(target);
        return created;
    }

    /** API-S10 (REQ-18, EC-19): CLINIC marks the visit urgent; its live entries move to the front of their queues (U ordering). */
    @Transactional
    public Visit markUrgent(UUID visitId, String reason, Actor actor) {
        if (!actor.hasRole("CLINIC")) {
            throw ApiException.forbidden("CLINIC role required to mark a patient urgent");
        }
        Visit v = visitService.markUrgent(visitId, reason, actor);
        for (QueueEntry e : entries.liveForVisit(visitId)) {
            publishQueueUpdated(e.getStationId(), visitId);
        }
        return v;
    }

    /** API-P05 (REQ-08): the patient says "I'm here" or "I'll wait elsewhere"; the station's hold is re-evaluated. */
    @Transactional
    public void setPresence(UUID visitId, QueueEntry.Presence presence, Actor actor) {
        Instant now = Instant.now(clock);
        visitService.setPresence(visitId, Visit.Presence.valueOf(presence.name()));
        for (QueueEntry e : entries.liveForVisit(visitId)) {
            if (e.getStatus() == QueueEntry.Status.WAITING) {
                e.setPresence(presence, now);
                if (presence == QueueEntry.Presence.PHYSICAL && e.isHeld()) {
                    e.release(now);
                }
                rebalanceHold(stations.station(e.getStationId()));
                publishQueueUpdated(e.getStationId(), visitId);
            }
        }
        audit.record(actor, "visit.presence", "visit", visitId.toString(), null, Map.of("presence", presence.name()));
    }

    /** API-P06 (REQ-09): the patient acknowledged the call; the counter sees the hint on the row. */
    @Transactional
    public void onMyWay(UUID visitId, Actor actor) {
        Instant now = Instant.now(clock);
        for (QueueEntry e : entries.liveForVisit(visitId)) {
            if (e.getStatus() == QueueEntry.Status.CALLED || e.getStatus() == QueueEntry.Status.SERVING) {
                e.onMyWay(now);
                publishQueueUpdated(e.getStationId(), null);
            }
        }
    }

    /**
     * Virtual-queue hold with hysteresis (docs/spec/02 §4): occupancy = physical patients waiting or called over the
     * station's waiting capacity. At or above HOLD_ON the virtual entries are held (ineligible, their FIVE_LEFT deferred);
     * below HOLD_OFF, or after MAX_HOLD_MIN, they are released. A station without a capacity never holds.
     */
    @Transactional
    public void rebalanceHold(Station station) {
        if (station.getWaitingCapacity() <= 0) {
            return;
        }
        Instant now = Instant.now(clock);
        List<QueueEntry> live = entries.liveAtStation(station.getId());
        long physical = live.stream().filter(e -> (e.getStatus() == QueueEntry.Status.WAITING || e.getStatus() == QueueEntry.Status.CALLED)
                && e.getPresence() == QueueEntry.Presence.PHYSICAL).count();
        double occupancy = physical / (double) station.getWaitingCapacity();
        boolean changed = false;
        for (QueueEntry e : live) {
            if (e.getStatus() != QueueEntry.Status.WAITING || e.getPresence() != QueueEntry.Presence.VIRTUAL) {
                continue;
            }
            boolean overdue = e.isHeld() && e.getHeldSince() != null
                    && Duration.between(e.getHeldSince(), now).toMinutes() >= props.getQueue().getMaxHoldMin();
            if (!e.isHeld() && occupancy >= props.getQueue().getHoldOn()) {
                e.hold(now);
                callEvents.save(new CallEvent(e, CallEvent.Type.HOLD, "system", null, now, "occupancy " + occupancy));
                changed = true;
            } else if (e.isHeld() && (occupancy < props.getQueue().getHoldOff() || overdue)) {
                e.release(now);
                callEvents.save(new CallEvent(e, CallEvent.Type.RELEASE, "system", null, now, overdue ? "max hold" : "occupancy " + occupancy));
                changed = true;
            }
        }
        if (changed) {
            publishQueueUpdated(station.getId(), null);
            live.stream().filter(e -> e.getPresence() == QueueEntry.Presence.VIRTUAL).map(QueueEntry::getVisitId).distinct().forEach(this::publishPosition);
        }
    }

    /** Held virtual patients are released after MAX_HOLD_MIN even when nothing else changes at the station. */
    @Scheduled(fixedDelayString = "PT60S", initialDelayString = "PT60S")
    @Transactional
    public void holdSweep() {
        if (!locks.tryLock("hold-sweep")) {
            return; // another instance is running it
        }
        for (Station s : stations.stations()) {
            if (s.getWaitingCapacity() > 0) {
                rebalanceHold(s);
            }
        }
    }

    // ---- queue rules per station ("Peraturan giliran", V10) -------------------------------------------------

    /**
     * Late arrival rule: when the station has {@code late_arrival_min} and {@code reference} (check-in, or the counter
     * scan where arrival is required) is that much after the appointment of this step, the entry is marked late: standard
     * weight, joining time not before {@code reference}. Entries already late, or without an appointment, are left alone.
     */
    private void applyLateRule(QueueEntry entry, Station station, Instant reference, Instant now) {
        if (entry.isLate() || station.getLateArrivalMin() == null) {
            return;
        }
        Integer late = QueueRules.minutesLate(queries.appointmentAt(entry.getStepId()), reference, station.getLateArrivalMin());
        if (late == null) {
            return;
        }
        BigDecimal before = entry.getWeight();
        entry.markLate(late, standardWeight(), reference, now);
        Map<String, Object> after = new HashMap<>();
        after.put("ticket", entry.getTicketNo());
        after.put("late_min", late);
        after.put("weight", String.valueOf(entry.getWeight()));
        after.put("joined_at", String.valueOf(entry.getJoinedAt()));
        audit.record(Actor.system(), "queue.late_arrival", "entry", entry.getId().toString(), Map.of("weight", String.valueOf(before)), after);
    }

    private BigDecimal standardWeight() {
        PriorityCategory std = stations.priorityCategories().get("STANDARD");
        return std != null && std.getWeight() != null ? std.getWeight() : BigDecimal.valueOf(props.getQueue().getWeightStandard());
    }

    /**
     * Automatic no-show rule, every {@code AUTO_NO_SHOW_SWEEP_SEC}: at stations with the rule on, a CALLED entry not
     * served {@code CALL_TIMEOUT_MIN} after its last call, called at least the station's number of times (default
     * MAX_CALLS), is re-queued at the end once and released as NO_SHOW the next time. Returns the entries changed.
     */
    @Scheduled(fixedDelayString = "${hqs.queue.auto-no-show-sweep-sec:30}000", initialDelayString = "${hqs.queue.auto-no-show-sweep-sec:30}000")
    public int autoNoShowSweep() {
        int n = 0;
        for (Station s : stations.stations()) {
            if (!s.isAutoNoShowEnabled()) {
                continue;
            }
            // one transaction per station: a failure at one station rolls back only that station, and the advisory lock
            // keeps a second instance from re-queueing the same CALLED entries at the same time
            try {
                Integer changed = sweepTx.execute(status -> locks.tryLock("auto-no-show:" + s.getId()) ? autoNoShow(s) : 0);
                n += changed == null ? 0 : changed;
            } catch (RuntimeException ex) {
                log.warn("automatic no-show sweep failed at station {}: {}", s.getId(), ex.toString());
            }
        }
        return n;
    }

    private int autoNoShow(Station station) {
        Instant now = Instant.now(clock);
        Duration timeout = Duration.ofMinutes(props.getQueue().getCallTimeoutMin());
        int n = 0;
        for (QueueEntry e : entries.calledAtStation(station.getId())) {
            QueueRules.AutoAction action = QueueRules.autoNoShow(e.getStatus(), e.getCallCount(), e.getLastCalledAt(), e.getRequeueCount(),
                    station.getAutoNoShowAfterCalls(), props.getQueue().getMaxCalls(), station.isAutoRequeueOnce(), timeout, now);
            switch (action) {
                case REQUEUE -> autoRequeue(e, now);
                case RELEASE -> autoRelease(e, station, now);
                case NONE -> {
                    continue;
                }
            }
            n++;
        }
        return n;
    }

    /** First strike: the entry leaves the room and goes back to the end of the waiting list with its number (EV entry.skipped). */
    private void autoRequeue(QueueEntry e, Instant now) {
        Actor system = Actor.system();
        String servicePointId = e.getServicePointId();
        int calls = e.getCallCount();
        Map<String, Object> payload = basePayload(e); // still carries the room, so the door and TV clear the number
        callEvents.save(new CallEvent(e, CallEvent.Type.SKIP, system.effectiveUser(), null, now, "AUTO_REQUEUE"));
        releaseServicePoint(e);
        e.requeue(now);
        audit.record(system, "queue.auto_requeue", "entry", e.getId().toString(), Map.of("status", "CALLED", "call_count", calls),
                Map.of("status", "WAITING", "ticket", e.getTicketNo(), "requeue_count", e.getRequeueCount(), "reason", "AUTO_NO_SHOW"));
        payload.put("status", e.getStatus().name());
        payload.put("call_count", e.getCallCount());
        payload.put("requeued", true);
        payload.put("reason", "AUTO_REQUEUE");
        outbox.publish(DomainEvent.of(EventTypes.ENTRY_SKIPPED, "entry", e.getId().toString(), payload).at(e.getStationId(), servicePointId, e.getVisitId()));
        publishQueueUpdated(e.getStationId(), e.getVisitId());
    }

    /** Second strike (or the first when re-queue is off): NO_SHOW, held, recallable by staff as today (EV entry.no_show). */
    private void autoRelease(QueueEntry e, Station station, Instant now) {
        Actor system = Actor.system();
        e.noShow(now);
        releaseServicePoint(e);
        callEvents.save(new CallEvent(e, CallEvent.Type.NO_SHOW, system.effectiveUser(), null, now, "AUTO"));
        audit.record(system, "queue.no_show", "entry", e.getId().toString(), Map.of("status", "CALLED"),
                Map.of("ticket", e.getTicketNo(), "reason", "AUTO_NO_SHOW", "requeue_count", e.getRequeueCount()));
        publishNoShow(e, station);
    }

    /** EC-10: the end-of-day sweep cancels what is still live for a visit; the journey module closes the visit. */
    @Transactional
    public int cancelLive(UUID visitId, Actor actor) {
        Instant now = Instant.now(clock);
        int n = 0;
        for (QueueEntry e : entries.liveForVisit(visitId)) {
            releaseServicePoint(e);
            e.cancel(now);
            publishQueueUpdated(e.getStationId(), null);
            n++;
        }
        if (n > 0) {
            audit.record(actor, "queue.cancel_live", "visit", visitId.toString(), null, Map.of("entries", n, "reason", "END_OF_DAY"));
        }
        return n;
    }
}
