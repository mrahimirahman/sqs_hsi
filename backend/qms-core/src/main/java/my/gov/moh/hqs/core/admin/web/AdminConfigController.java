package my.gov.moh.hqs.core.admin.web;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Facility;
import my.gov.moh.hqs.core.admin.IssuingLocation;
import my.gov.moh.hqs.core.admin.PosterCodes;
import my.gov.moh.hqs.core.admin.PriorityCategory;
import my.gov.moh.hqs.core.admin.SequencingRule;
import my.gov.moh.hqs.core.admin.ServicePoint;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.admin.TicketSeries;
import my.gov.moh.hqs.core.admin.TicketSeriesRule;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Runtime configuration of numbering and queues (REQ-38, ADR-0018, docs/spec/04 §5): facility numbering, issuing
 * locations (API-A16), ticket series (API-A17), series rules (API-A18), priority categories (API-A04), service-point
 * series (API-A02) and journey rules (API-A03). Reads need ADMIN or MANAGEMENT, changes need ADMIN; every change is audited.
 * Changes apply to the next check-in or call; issued tickets keep their series (INV-6).
 */
@RestController
@RequestMapping("/api/v1/admin")
@Transactional
public class AdminConfigController {

    private static final Pattern SERIES_CODE = Pattern.compile("[A-Z][A-Z0-9]{0,3}");
    private static final Pattern CODE = Pattern.compile("[A-Z0-9][A-Z0-9_-]{0,31}");

    private final AdminRepositories.Facilities facilities;
    private final AdminRepositories.IssuingLocations locations;
    private final AdminRepositories.TicketSeriesRepo series;
    private final AdminRepositories.TicketSeriesRules seriesRules;
    private final AdminRepositories.PriorityCategories categories;
    private final AdminRepositories.Stations stationRepo;
    private final AdminRepositories.ServicePoints servicePoints;
    private final AdminRepositories.SequencingRules rules;
    private final StationService stations;
    private final AuditService audit;
    private final HqsProperties props;

    public AdminConfigController(AdminRepositories.Facilities facilities, AdminRepositories.IssuingLocations locations,
                                 AdminRepositories.TicketSeriesRepo series, AdminRepositories.TicketSeriesRules seriesRules,
                                 AdminRepositories.PriorityCategories categories, AdminRepositories.Stations stationRepo,
                                 AdminRepositories.ServicePoints servicePoints, AdminRepositories.SequencingRules rules,
                                 StationService stations, AuditService audit, HqsProperties props) {
        this.facilities = facilities;
        this.locations = locations;
        this.series = series;
        this.seriesRules = seriesRules;
        this.categories = categories;
        this.stationRepo = stationRepo;
        this.servicePoints = servicePoints;
        this.rules = rules;
        this.stations = stations;
        this.audit = audit;
        this.props = props;
    }

    // ---- views --------------------------------------------------------------------------------------------

    public record FacilityView(String code, String name, String ticketScope, String defaultLocation) {
    }

    public record LocationView(String code, String nameBm, String nameEn, boolean ownNumbering, boolean active, boolean selfPaymentEnabled) {
    }

    public record SeriesView(String code, String locationCode, String nameBm, String nameEn, String countersBm, String countersEn,
                             int digits, String ordering, boolean active, int sortOrder, List<String> servicePoints) {
    }

    public record SeriesRuleView(UUID id, String locationCode, String kind, String seriesCode, List<String> values, int rank,
                                 String messageBm, String messageEn, boolean active, String note) {
    }

    public record CategoryView(String code, BigDecimal weight, String source, Integer minAge, boolean citizenOnly, String hisFlag,
                               boolean declarable, boolean requiresProof, int rank, String labelBm, String labelEn, boolean active) {
    }

    public record ServicePointView(String id, String label, String kind, String status, List<String> series, boolean implicitServeStart, int sortOrder) {
    }

    public record StationView(String id, String nameBm, String nameEn, String type, String hisCode, String department, String locationCode,
                              String status, boolean arrivalRequired, List<ServicePointView> servicePoints,
                              boolean autoNoShowEnabled, Integer autoNoShowAfterCalls, boolean autoRequeueOnce, Integer lateArrivalMin,
                              int maxCalls, int callTimeoutMin) {
    }

    public record RuleView(UUID id, String type, Map<String, Object> config, int priority, boolean active, String note) {
    }

    public record ConfigSnapshot(FacilityView facility, List<LocationView> locations, List<SeriesView> series, List<SeriesRuleView> seriesRules,
                                 List<CategoryView> priorityCategories, List<StationView> stations, List<RuleView> rules) {
    }

    /** API-A16..A19 in one read, for the settings screen. */
    @GetMapping("/config")
    @Transactional(readOnly = true)
    public ConfigSnapshot config(Actor actor) {
        return new ConfigSnapshot(facilityView(), locations(actor), series(actor), seriesRules(actor), categories(actor), stations(actor), rules(actor));
    }

    // ---- facility (API-A01, numbering part) ------------------------------------------------------------

    public record FacilityRequest(String defaultLocation, Facility.TicketScope ticketScope) {
    }

    @PutMapping("/facility")
    public FacilityView updateFacility(@RequestBody FacilityRequest req, Actor actor) {
        requireAdmin(actor);
        Facility f = stations.facility();
        if (req.defaultLocation() != null && !req.defaultLocation().isBlank()) {
            requireLocation(req.defaultLocation());
        }
        FacilityView before = facilityView();
        f.configureNumbering(req.defaultLocation(), req.ticketScope());
        facilities.save(f);
        FacilityView after = facilityView();
        audit.record(actor, "config.facility.update", "facility", f.getCode(), map(before), map(after));
        return after;
    }

    // ---- issuing locations (API-A16) ----------------------------------------------------------------------

    public record LocationRequest(String nameBm, String nameEn, Boolean ownNumbering, Boolean active, Boolean selfPaymentEnabled) {
    }

    @GetMapping("/issuing-locations")
    @Transactional(readOnly = true)
    public List<LocationView> locations(Actor actor) {
        return locations.findByKeyFacilityCode(props.getFacility()).stream().map(this::view).toList();
    }

    @PutMapping("/issuing-locations/{code}")
    public LocationView putLocation(@PathVariable String code, @RequestBody LocationRequest req, Actor actor) {
        requireAdmin(actor);
        String c = code.trim().toUpperCase();
        if (!CODE.matcher(c).matches()) {
            throw ApiException.validation("Location code must be letters, digits, '-' or '_' (max 32)");
        }
        requireText(req.nameBm(), "name_bm");
        requireText(req.nameEn(), "name_en");
        IssuingLocation l = locations.findById(new IssuingLocation.Key(props.getFacility(), c)).orElseGet(() -> new IssuingLocation(props.getFacility(), c));
        Map<String, Object> before = l.getNameBm() == null ? null : map(view(l));
        l.update(req.nameBm().trim(), req.nameEn().trim(), Boolean.TRUE.equals(req.ownNumbering()), req.active() == null || req.active());
        if (req.selfPaymentEnabled() != null) {
            l.setSelfPaymentEnabled(req.selfPaymentEnabled());
        }
        locations.save(l);
        audit.record(actor, before == null ? "config.location.create" : "config.location.update", "issuing_location", c, before, map(view(l)));
        return view(l);
    }

    public record PosterView(String locationCode, String posterCode, String url, String qrPayload) {
    }

    /** API-A21: the poster QR for a location (docs/spec/13 §1, SCR-10): a URL into the patient app with the derived poster code. */
    @GetMapping("/issuing-locations/{code}/poster")
    public PosterView poster(@PathVariable String code) {
        String c = code.trim().toUpperCase();
        IssuingLocation l = locations.findById(new IssuingLocation.Key(props.getFacility(), c)).orElseThrow(() -> ApiException.notFound("issuing location " + c));
        String posterCode = PosterCodes.code(props.getSecurity().derivationSecret(), props.getFacility(), l.code());
        String url = props.getPublicBaseUrl().replaceAll("/+$", "") + "/daftar?lokasi=" + l.code() + "&kod=" + posterCode;
        return new PosterView(l.code(), posterCode, url, url);
    }

    // ---- ticket series (API-A17) --------------------------------------------------------------------------

    public record SeriesRequest(String locationCode, String nameBm, String nameEn, String countersBm, String countersEn, Integer digits,
                                TicketSeries.Ordering ordering, Boolean active, Integer sortOrder) {
    }

    @GetMapping("/ticket-series")
    @Transactional(readOnly = true)
    public List<SeriesView> series(Actor actor) {
        Map<String, List<String>> pointsBySeries = new HashMap<>();
        for (Station st : stations.stations()) {
            for (ServicePoint sp : stations.servicePoints(st.getId())) {
                sp.seriesList().forEach(code -> pointsBySeries.computeIfAbsent(code, k -> new ArrayList<>()).add(sp.getId()));
            }
        }
        return series.findByKeyFacilityCodeOrderBySortOrderAsc(props.getFacility()).stream()
                .map(s -> view(s, pointsBySeries.getOrDefault(s.code(), List.of()))).toList();
    }

    @PutMapping("/ticket-series/{code}")
    public SeriesView putSeries(@PathVariable String code, @RequestBody SeriesRequest req, Actor actor) {
        requireAdmin(actor);
        String c = code.trim().toUpperCase();
        if (!SERIES_CODE.matcher(c).matches()) {
            throw ApiException.validation("Series code must start with a letter and have at most 4 letters or digits, e.g. A or PD");
        }
        requireLocation(req.locationCode());
        requireText(req.nameBm(), "name_bm");
        requireText(req.nameEn(), "name_en");
        int digits = req.digits() == null ? 4 : req.digits();
        if (digits < 2 || digits > 6) {
            throw ApiException.validation("digits must be between 2 and 6");
        }
        TicketSeries s = series.findById(new TicketSeries.Key(props.getFacility(), c)).orElseGet(() -> new TicketSeries(props.getFacility(), c));
        Map<String, Object> before = s.getNameBm() == null ? null : map(view(s, List.of()));
        s.update(req.locationCode(), req.nameBm().trim(), req.nameEn().trim(), blankToNull(req.countersBm()), blankToNull(req.countersEn()), digits,
                req.ordering() == null ? TicketSeries.Ordering.WEIGHTED : req.ordering(), req.active() == null || req.active(),
                req.sortOrder() == null ? 0 : req.sortOrder());
        series.save(s);
        audit.record(actor, before == null ? "config.series.create" : "config.series.update", "ticket_series", c, before, map(view(s, List.of())));
        return view(s, List.of());
    }

    // ---- series rules (API-A18) ---------------------------------------------------------------------------

    public record SeriesRuleRequest(String locationCode, TicketSeriesRule.Kind kind, String seriesCode, List<String> values, Integer rank,
                                    String messageBm, String messageEn, Boolean active, String note) {
    }

    @GetMapping("/ticket-series-rules")
    @Transactional(readOnly = true)
    public List<SeriesRuleView> seriesRules(Actor actor) {
        return seriesRules.findByFacilityCodeOrderByLocationCodeAscRankAsc(props.getFacility()).stream().map(this::view).toList();
    }

    @PostMapping("/ticket-series-rules")
    public ResponseEntity<SeriesRuleView> createSeriesRule(@RequestBody SeriesRuleRequest req, Actor actor) {
        requireAdmin(actor);
        TicketSeriesRule r = new TicketSeriesRule(props.getFacility(), req.locationCode());
        apply(r, req);
        seriesRules.save(r);
        audit.record(actor, "config.series_rule.create", "ticket_series_rule", r.getId().toString(), null, map(view(r)));
        return ResponseEntity.status(HttpStatus.CREATED).body(view(r));
    }

    @PutMapping("/ticket-series-rules/{id}")
    public SeriesRuleView putSeriesRule(@PathVariable UUID id, @RequestBody SeriesRuleRequest req, Actor actor) {
        requireAdmin(actor);
        TicketSeriesRule r = seriesRules.findById(id).orElseThrow(() -> ApiException.notFound("series rule " + id));
        Map<String, Object> before = map(view(r));
        apply(r, req);
        seriesRules.save(r);
        audit.record(actor, "config.series_rule.update", "ticket_series_rule", id.toString(), before, map(view(r)));
        return view(r);
    }

    @DeleteMapping("/ticket-series-rules/{id}")
    public ResponseEntity<Void> deleteSeriesRule(@PathVariable UUID id, Actor actor) {
        requireAdmin(actor);
        TicketSeriesRule r = seriesRules.findById(id).orElseThrow(() -> ApiException.notFound("series rule " + id));
        Map<String, Object> before = map(view(r));
        seriesRules.delete(r);
        audit.record(actor, "config.series_rule.delete", "ticket_series_rule", id.toString(), before, null);
        return ResponseEntity.noContent().build();
    }

    private void apply(TicketSeriesRule r, SeriesRuleRequest req) {
        if (req.kind() == null) {
            throw ApiException.validation("kind is required: CATEGORY, DEPARTMENT, REDIRECT or DEFAULT");
        }
        requireLocation(req.locationCode());
        List<String> values = req.values() == null ? List.of() : req.values().stream().map(String::trim).filter(v -> !v.isEmpty()).toList();
        switch (req.kind()) {
            case CATEGORY -> {
                if (values.isEmpty()) {
                    throw ApiException.validation("A CATEGORY rule needs at least one category code");
                }
                Set<String> known = categories.findByKeyFacilityCode(props.getFacility()).stream().map(PriorityCategory::code).collect(Collectors.toSet());
                values.stream().map(String::toUpperCase).filter(v -> !known.contains(v)).findFirst().ifPresent(v -> {
                    throw ApiException.validation("Unknown priority category " + v);
                });
            }
            case DEPARTMENT, REDIRECT -> {
                if (values.isEmpty()) {
                    throw ApiException.validation("A " + req.kind() + " rule needs at least one department, station id or HIS code");
                }
            }
            case DEFAULT -> values = List.of();
        }
        if (req.kind() == TicketSeriesRule.Kind.REDIRECT) {
            requireText(req.messageBm(), "message_bm");
            requireText(req.messageEn(), "message_en");
        } else {
            TicketSeries s = series.findById(new TicketSeries.Key(props.getFacility(), req.seriesCode() == null ? "" : req.seriesCode().toUpperCase()))
                    .orElseThrow(() -> ApiException.validation("series_code must name an existing series"));
            if (!s.getLocationCode().equals(req.locationCode())) {
                throw ApiException.validation("Series " + s.code() + " belongs to location " + s.getLocationCode() + ", not " + req.locationCode());
            }
        }
        r.update(req.locationCode(), req.kind(), req.seriesCode() == null ? null : req.seriesCode().toUpperCase(), values,
                req.rank() == null ? 100 : req.rank(), req.messageBm(), req.messageEn(), req.active() == null || req.active(), req.note());
    }

    // ---- priority categories (API-A04) --------------------------------------------------------------------

    public record CategoryRequest(BigDecimal weight, String source, Integer minAge, Boolean citizenOnly, String hisFlag, Boolean declarable,
                                  Boolean requiresProof, Integer rank, String labelBm, String labelEn, Boolean active) {
    }

    @GetMapping("/priority-categories")
    @Transactional(readOnly = true)
    public List<CategoryView> categories(Actor actor) {
        return categories.findByKeyFacilityCode(props.getFacility()).stream()
                .sorted(java.util.Comparator.comparingInt(PriorityCategory::getRank)).map(this::view).toList();
    }

    @PutMapping("/priority-categories/{code}")
    public CategoryView putCategory(@PathVariable String code, @RequestBody CategoryRequest req, Actor actor) {
        requireAdmin(actor);
        String c = code.trim().toUpperCase();
        if (!CODE.matcher(c).matches() || c.length() > 16) {
            throw ApiException.validation("Category code must be letters, digits or '_' (max 16)");
        }
        BigDecimal weight = req.weight() == null ? BigDecimal.ONE : req.weight();
        if (weight.compareTo(new BigDecimal("0.10")) < 0 || weight.compareTo(new BigDecimal("9.99")) > 0) {
            throw ApiException.validation("weight must be between 0.10 and 9.99");
        }
        if (req.minAge() != null && (req.minAge() < 0 || req.minAge() > 120)) {
            throw ApiException.validation("min_age must be between 0 and 120");
        }
        PriorityCategory pc = categories.findById(new PriorityCategory.Key(props.getFacility(), c)).orElseGet(() -> new PriorityCategory(props.getFacility(), c));
        Map<String, Object> before = pc.getWeight() == null ? null : map(view(pc));
        pc.update(weight, req.source() == null ? (pc.getSource() == null ? "COUNTER" : pc.getSource()) : req.source(), req.minAge(),
                Boolean.TRUE.equals(req.citizenOnly()), req.hisFlag(), Boolean.TRUE.equals(req.declarable()), Boolean.TRUE.equals(req.requiresProof()),
                req.rank() == null ? 100 : req.rank(), req.labelBm(), req.labelEn(), req.active() == null || req.active());
        categories.save(pc);
        audit.record(actor, before == null ? "config.category.create" : "config.category.update", "priority_category", c, before, map(view(pc)));
        return view(pc);
    }

    // ---- stations and service points (API-A02) ----------------------------------------------------------

    public record ServicePointRequest(String label, ServicePoint.Status status, List<String> series, Boolean implicitServeStart) {
    }

    @GetMapping("/stations")
    @Transactional(readOnly = true)
    public List<StationView> stations(Actor actor) {
        return stations.stations().stream().map(this::stationView).toList();
    }

    private StationView stationView(Station st) {
        return new StationView(st.getId(), st.getNameBm(), st.getNameEn(), st.getType().name(), st.getHisCode(),
                st.getDepartment(), st.getLocationCode(), st.getStatus().name(), st.isArrivalRequired(),
                stations.servicePoints(st.getId()).stream().map(this::view).toList(),
                st.isAutoNoShowEnabled(), st.getAutoNoShowAfterCalls(), st.isAutoRequeueOnce(), st.getLateArrivalMin(),
                props.getQueue().getMaxCalls(), props.getQueue().getCallTimeoutMin());
    }

    /**
     * Queue rules ("Peraturan giliran", docs/spec/02 §6): {@code autoNoShowAfterCalls} 1–10 or 0 for MAX_CALLS;
     * {@code lateArrivalMin} 1–480 or 0 to switch the late-arrival rule off. Absent fields stay as they are.
     */
    public record StationRequest(Boolean arrivalRequired, Integer waitingCapacity, Boolean autoNoShowEnabled, Integer autoNoShowAfterCalls,
                                 Boolean autoRequeueOnce, Integer lateArrivalMin) {
    }

    /**
     * API-A20 (REQ-43): per-station switch "arrival required" (call-next sees only patients scanned in at the counter),
     * waiting capacity and the queue rules: automatic no-show and late arrival (docs/spec/02 §6).
     */
    @PutMapping("/stations/{stationId}")
    public StationView putStation(@PathVariable String stationId, @RequestBody StationRequest req, Actor actor) {
        requireAdmin(actor);
        Station st = stations.station(stationId);
        Map<String, Object> before = map(stationView(st));
        if (req.waitingCapacity() != null) {
            st.setWaitingCapacity(req.waitingCapacity()); // virtual-queue hold threshold base (docs/spec/02 §4)
        }
        if (req.arrivalRequired() != null) {
            st.setArrivalRequired(req.arrivalRequired());
        }
        if (req.autoNoShowAfterCalls() != null && (req.autoNoShowAfterCalls() < 0 || req.autoNoShowAfterCalls() > 10)) {
            throw ApiException.validation("auto_no_show_after_calls must be between 1 and 10, or 0 for MAX_CALLS");
        }
        if (req.lateArrivalMin() != null && (req.lateArrivalMin() < 0 || req.lateArrivalMin() > 480)) {
            throw ApiException.validation("late_arrival_min must be between 1 and 480, or 0 to switch the rule off");
        }
        st.configureQueueRules(req.autoNoShowEnabled(), req.autoNoShowAfterCalls(), req.autoRequeueOnce(), req.lateArrivalMin());
        stationRepo.save(st);
        audit.record(actor, "config.station.update", "station", stationId, before, map(stationView(st)));
        return stationView(st);
    }

    @PutMapping("/stations/{stationId}/service-points/{servicePointId}")
    public ServicePointView putServicePoint(@PathVariable String stationId, @PathVariable("servicePointId") String id, @RequestBody ServicePointRequest req, Actor actor) {
        requireAdmin(actor);
        ServicePoint sp = stations.servicePoint(id);
        if (!sp.getStationId().equals(stationId)) {
            throw ApiException.notFound("service point " + id + " at station " + stationId);
        }
        if (req.series() != null) {
            Set<String> known = series.findByKeyFacilityCodeOrderBySortOrderAsc(props.getFacility()).stream().map(TicketSeries::code).collect(Collectors.toSet());
            req.series().stream().map(String::trim).filter(s -> !s.isEmpty()).map(String::toUpperCase).filter(s -> !known.contains(s)).findFirst()
                    .ifPresent(s -> {
                        throw ApiException.validation("Unknown series " + s);
                    });
        }
        if (req.status() == ServicePoint.Status.CLOSED && sp.isBusy()) {
            throw ApiException.conflict("SERVICE_POINT_BUSY", "Finish the current patient before closing " + sp.getLabel());
        }
        Map<String, Object> before = map(view(sp));
        sp.configure(req.label(), req.status(), req.series() == null ? null : req.series().stream().map(String::toUpperCase).toList(), req.implicitServeStart());
        servicePoints.save(sp);
        audit.record(actor, "config.service_point.update", "service_point", id, before, map(view(sp)));
        return view(sp);
    }

    // ---- journey rules (API-A03) --------------------------------------------------------------------------

    public record RuleRequest(Boolean active, Integer priority, Map<String, Object> config, String note) {
    }

    @GetMapping("/rules")
    @Transactional(readOnly = true)
    public List<RuleView> rules(Actor actor) {
        return rules.findByFacilityCodeOrderByPriorityAsc(props.getFacility()).stream().map(this::view).toList();
    }

    @PutMapping("/rules/{id}")
    public RuleView putRule(@PathVariable UUID id, @RequestBody RuleRequest req, Actor actor) {
        requireAdmin(actor);
        SequencingRule r = rules.findById(id).orElseThrow(() -> ApiException.notFound("rule " + id));
        Map<String, Object> before = map(view(r));
        r.update(req.active(), req.priority(), req.config(), req.note());
        rules.save(r);
        audit.record(actor, "config.rule.update", "sequencing_rule", id.toString(), before, map(view(r)));
        return view(r);
    }

    // ---- helpers ------------------------------------------------------------------------------------------

    private void requireAdmin(Actor actor) {
        if (actor == null || !actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("Changing the configuration needs the ADMIN role");
        }
    }

    private void requireLocation(String code) {
        if (code == null || locations.findById(new IssuingLocation.Key(props.getFacility(), code)).isEmpty()) {
            throw ApiException.validation("location_code must name an existing issuing location");
        }
    }

    private static void requireText(String v, String field) {
        if (v == null || v.isBlank()) {
            throw ApiException.validation(field + " is required");
        }
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private FacilityView facilityView() {
        Facility f = stations.facility();
        return new FacilityView(f.getCode(), f.getNameBm(), f.getTicketScope().name(), f.getDefaultLocation());
    }

    private LocationView view(IssuingLocation l) {
        return new LocationView(l.code(), l.getNameBm(), l.getNameEn(), l.isOwnNumbering(), l.isActive(), l.isSelfPaymentEnabled());
    }

    private SeriesView view(TicketSeries s, List<String> points) {
        return new SeriesView(s.code(), s.getLocationCode(), s.getNameBm(), s.getNameEn(), s.getCountersBm(), s.getCountersEn(), s.getDigits(),
                s.getOrdering().name(), s.isActive(), s.getSortOrder(), points);
    }

    private SeriesRuleView view(TicketSeriesRule r) {
        return new SeriesRuleView(r.getId(), r.getLocationCode(), r.getKind().name(), r.getSeriesCode(), r.values(), r.getRank(),
                r.getMessageBm(), r.getMessageEn(), r.isActive(), r.getNote());
    }

    private CategoryView view(PriorityCategory c) {
        return new CategoryView(c.code(), c.getWeight(), c.getSource(), c.getMinAge(), c.isCitizenOnly(), c.getHisFlag(), c.isDeclarable(),
                c.isRequiresProof(), c.getRank(), c.getLabelBm(), c.getLabelEn(), c.isActive());
    }

    private ServicePointView view(ServicePoint sp) {
        return new ServicePointView(sp.getId(), sp.getLabel(), sp.getKind().name(), sp.getStatus().name(), sp.seriesList(), sp.isImplicitServeStart(), sp.getSortOrder());
    }

    private RuleView view(SequencingRule r) {
        return new RuleView(r.getId(), r.getType().name(), r.getConfig(), r.getPriority(), r.isActive(), r.getNote());
    }

    /** Record components as an ordered map for the audit trail. */
    private static Map<String, Object> map(Record r) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (var c : r.getClass().getRecordComponents()) {
            try {
                Object v = c.getAccessor().invoke(r);
                m.put(c.getName(), v instanceof List<?> l ? String.join(",", l.stream().map(String::valueOf).toList()) : v == null ? null : String.valueOf(v));
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException(e);
            }
        }
        return m;
    }
}
