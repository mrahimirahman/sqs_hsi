package my.gov.moh.hqs.core.admin;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Read side of the numbering configuration (REQ-38, ADR-0018): which location issues a number, which series a patient
 * gets, which category a patient has, and how a counter orders its series. All values come from the database, so a
 * change through the admin API (API-A04, API-A16..A19) applies to the next check-in without a release.
 */
@Service
@Transactional(readOnly = true)
public class NumberingService {

    private final AdminRepositories.IssuingLocations locations;
    private final AdminRepositories.TicketSeriesRepo series;
    private final AdminRepositories.TicketSeriesRules rules;
    private final AdminRepositories.PriorityCategories categories;
    private final AdminRepositories.Devices devices;
    private final StationService stations;
    private final HqsProperties props;

    public NumberingService(AdminRepositories.IssuingLocations locations, AdminRepositories.TicketSeriesRepo series,
                            AdminRepositories.TicketSeriesRules rules, AdminRepositories.PriorityCategories categories,
                            AdminRepositories.Devices devices, StationService stations, HqsProperties props) {
        this.locations = locations;
        this.series = series;
        this.rules = rules;
        this.categories = categories;
        this.devices = devices;
        this.stations = stations;
        this.props = props;
    }

    /** The preferred location when it exists and is active, else the facility default (may be null when none is configured). */
    public String resolveLocation(String preferred) {
        if (preferred != null && locations.findById(new IssuingLocation.Key(props.getFacility(), preferred)).filter(IssuingLocation::isActive).isPresent()) {
            return preferred;
        }
        return stations.facility().getDefaultLocation();
    }

    /** Location of a kiosk or other device, if configured. */
    public String locationOfDevice(String deviceId) {
        return deviceId == null ? null : devices.findById(deviceId).map(Device::getLocationCode).orElse(null);
    }

    /** Location of a staff member's acting service point (counter check-in), if its station belongs to one. */
    public String locationOfServicePoint(String servicePointId) {
        if (servicePointId == null) {
            return null;
        }
        try {
            return stations.station(stations.servicePoint(servicePointId).getStationId()).getLocationCode();
        } catch (RuntimeException notFound) {
            return null;
        }
    }

    public Optional<IssuingLocation> location(String code) {
        return code == null ? Optional.empty() : locations.findById(new IssuingLocation.Key(props.getFacility(), code));
    }

    public Optional<TicketSeries> series(String code) {
        return code == null ? Optional.empty() : series.findById(new TicketSeries.Key(props.getFacility(), code));
    }

    /** The series to number from; the facility fallback (A, four digits) when the code is unknown or null. */
    public TicketSeries seriesOrFallback(String code) {
        return series(code).orElseGet(() -> TicketSeries.fallback(props.getFacility()));
    }

    public List<TicketSeries> seriesAt(String locationCode) {
        return series.findByKeyFacilityCodeOrderBySortOrderAsc(props.getFacility()).stream()
                .filter(s -> locationCode == null || locationCode.equals(s.getLocationCode())).toList();
    }

    /**
     * Chooses the series at a location for a category and the department of the earliest appointment (OQ-18 default).
     * Without any configured rule at the location, returns the fallback series.
     */
    public SeriesSelector.Choice choose(String locationCode, String category, Station department) {
        return choose(locationCode, category, department == null ? Set.of() : department.matchKeys());
    }

    /** As above with department keys given directly (upper-case), e.g. from the admin preview. */
    public SeriesSelector.Choice choose(String locationCode, String category, Set<String> departmentKeys) {
        String loc = resolveLocation(locationCode);
        if (loc == null) {
            return new SeriesSelector.Choice(TicketSeries.fallback(props.getFacility()), null);
        }
        List<TicketSeriesRule> locRules = rules.findByFacilityCodeAndLocationCode(props.getFacility(), loc);
        Map<String, TicketSeries> byCode = seriesAt(loc).stream().collect(Collectors.toMap(TicketSeries::code, Function.identity()));
        return SeriesSelector.choose(locRules, byCode, category, departmentKeys)
                .orElseGet(() -> byCode.values().stream().filter(TicketSeries::isActive).min(Comparator.comparingInt(TicketSeries::getSortOrder))
                        .map(s -> new SeriesSelector.Choice(s, null))
                        .orElseGet(() -> new SeriesSelector.Choice(TicketSeries.fallback(props.getFacility()), null)));
    }

    public List<PriorityCategory> categories() {
        return categories.findByKeyFacilityCode(props.getFacility()).stream()
                .sorted(Comparator.comparingInt(PriorityCategory::getRank)).toList();
    }

    public String deriveCategory(Integer age, String nationality, Set<String> hisFlags, Set<String> declared) {
        return CategoryPolicy.derive(categories(), age, nationality, hisFlags, declared);
    }

    /** Categories a patient may declare at the kiosk (e.g. blood donor). */
    public List<PriorityCategory> declarableCategories() {
        return categories().stream().filter(c -> c.isActive() && c.isDeclarable()).toList();
    }

    /** Open service points of a station that call the given series; at least 1 for estimates. */
    public long pointsServing(String stationId, String seriesCode) {
        return Math.max(1, stations.servicePoints(stationId).stream()
                .filter(sp -> sp.getStatus() == ServicePoint.Status.OPEN && sp.serves(seriesCode)).count());
    }

    /** True when at least one point of the station is restricted to some series: the queue is partitioned by series. */
    public boolean partitioned(String stationId) {
        return stations.servicePoints(stationId).stream().anyMatch(sp -> !sp.seriesList().isEmpty());
    }

    public TicketSeries.Ordering orderingOf(String seriesCode) {
        return series(seriesCode).map(TicketSeries::getOrdering).orElse(TicketSeries.Ordering.WEIGHTED);
    }

    /** FIFO when every series the point serves is FIFO; else weighted (docs/spec/02 §8.4). */
    public TicketSeries.Ordering orderingFor(ServicePoint sp) {
        List<String> codes = sp.seriesList();
        if (codes.isEmpty()) {
            return TicketSeries.Ordering.WEIGHTED;
        }
        boolean allFifo = codes.stream().map(this::series).allMatch(o -> o.map(s -> s.getOrdering() == TicketSeries.Ordering.FIFO).orElse(false));
        return allFifo ? TicketSeries.Ordering.FIFO : TicketSeries.Ordering.WEIGHTED;
    }
}
