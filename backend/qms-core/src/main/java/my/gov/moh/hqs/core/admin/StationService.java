package my.gov.moh.hqs.core.admin;

import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Read access to facility configuration for the other modules. */
@Service
@Transactional(readOnly = true)
public class StationService {

    private final AdminRepositories.Facilities facilities;
    private final AdminRepositories.Stations stations;
    private final AdminRepositories.ServicePoints servicePoints;
    private final AdminRepositories.PriorityCategories categories;
    private final AdminRepositories.SequencingRules rules;
    private final HqsProperties props;

    public StationService(AdminRepositories.Facilities facilities, AdminRepositories.Stations stations,
                          AdminRepositories.ServicePoints servicePoints, AdminRepositories.PriorityCategories categories,
                          AdminRepositories.SequencingRules rules, HqsProperties props) {
        this.facilities = facilities;
        this.stations = stations;
        this.servicePoints = servicePoints;
        this.categories = categories;
        this.rules = rules;
        this.props = props;
    }

    public Facility facility() {
        return facilities.findById(props.getFacility()).orElseThrow(() -> ApiException.notFound("facility " + props.getFacility()));
    }

    public Station station(String id) {
        return stations.findById(id).orElseThrow(() -> ApiException.notFound("station " + id));
    }

    public List<Station> stations() {
        return stations.findByFacilityCodeOrderBySortOrderAsc(props.getFacility());
    }

    public Station stationByHisCode(String hisCode) {
        return stations.findFirstByFacilityCodeAndHisCode(props.getFacility(), hisCode)
                .orElseThrow(() -> ApiException.notFound("station with HIS code " + hisCode));
    }

    public ServicePoint servicePoint(String id) {
        return servicePoints.findById(id).orElseThrow(() -> ApiException.notFound("service point " + id));
    }

    /** The service point locked for the current transaction; concurrent call-next on one room queue behind it. */
    public ServicePoint lockServicePoint(String id) {
        return servicePoints.lockById(id).orElseThrow(() -> ApiException.notFound("service point " + id));
    }

    public List<ServicePoint> servicePoints(String stationId) {
        return servicePoints.findByStationIdOrderBySortOrderAsc(stationId);
    }

    public long openServicePoints(String stationId) {
        return servicePoints.countByStationIdAndStatus(stationId, ServicePoint.Status.OPEN);
    }

    public Map<String, PriorityCategory> priorityCategories() {
        return categories.findByKeyFacilityCodeAndActiveTrue(props.getFacility()).stream()
                .collect(Collectors.toMap(PriorityCategory::code, Function.identity()));
    }

    public List<SequencingRule> activeRules() {
        return rules.findByFacilityCodeAndActiveTrueOrderByPriorityAsc(props.getFacility());
    }

    public int checkInWindowMin(Station station) {
        return station.getCheckInWindowMin() != null ? station.getCheckInWindowMin() : props.getQueue().getCheckInWindowMin();
    }
}
