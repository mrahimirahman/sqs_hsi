package my.gov.moh.hqs.core.admin.web;

import my.gov.moh.hqs.core.admin.AdminRepositories;
import my.gov.moh.hqs.core.admin.Facility;
import my.gov.moh.hqs.core.admin.Geofence;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.audit.AuditService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * API-A24: the facility geofence for phone check-in by location (docs/spec/08 §4, API-P18). Read by ADMIN or
 * MANAGEMENT, changed by ADMIN only, every change audited as {@code config.facility.geofence}. The centre is the
 * facility's own address, not patient data.
 */
@RestController
@RequestMapping("/api/v1/admin/facility/geofence")
public class GeofenceAdminController {

    private final StationService stations;
    private final AdminRepositories.Facilities facilities;
    private final AuditService audit;

    public GeofenceAdminController(StationService stations, AdminRepositories.Facilities facilities, AuditService audit) {
        this.stations = stations;
        this.facilities = facilities;
        this.audit = audit;
    }

    public record GeofenceView(String facility, boolean enabled, Double latitude, Double longitude, int radiusM,
                               int defaultRadiusM, int maxAccuracyM, int minRadiusM, int maxRadiusM) {
    }

    /** Omitted fields stay unchanged. */
    public record GeofenceRequest(Boolean enabled, Double latitude, Double longitude, Integer radiusM) {
    }

    @GetMapping
    public GeofenceView get() {
        return view(stations.facility());
    }

    @PutMapping
    @Transactional
    public GeofenceView put(@RequestBody GeofenceRequest req, Actor actor) {
        if (actor == null || !actor.hasRole("ADMIN")) {
            throw ApiException.forbidden("Changing the configuration needs the ADMIN role");
        }
        Facility f = stations.facility();
        GeofenceView before = view(f);
        Double lat = req.latitude() != null ? req.latitude() : f.getGeofenceLat();
        Double lng = req.longitude() != null ? req.longitude() : f.getGeofenceLng();
        int radius = req.radiusM() != null ? req.radiusM() : f.getGeofenceRadiusM();
        boolean enabled = req.enabled() != null ? req.enabled() : f.isGeofenceEnabled();
        if ((lat != null || lng != null) && !Geofence.validLatLng(lat, lng)) {
            throw ApiException.validation("latitude must be -90..90 and longitude -180..180");
        }
        if (radius < Geofence.MIN_RADIUS_M || radius > Geofence.MAX_RADIUS_M) {
            throw ApiException.validation("radius_m must be " + Geofence.MIN_RADIUS_M + ".." + Geofence.MAX_RADIUS_M);
        }
        if (enabled && (lat == null || lng == null)) {
            throw ApiException.validation("Set the latitude and longitude before switching phone check-in by location on");
        }
        f.configureGeofence(lat, lng, radius, enabled);
        facilities.save(f);
        GeofenceView after = view(f);
        audit.record(actor, "config.facility.geofence", "facility", f.getCode(), map(before), map(after));
        return after;
    }

    private static GeofenceView view(Facility f) {
        return new GeofenceView(f.getCode(), f.isGeofenceEnabled(), f.getGeofenceLat(), f.getGeofenceLng(), f.getGeofenceRadiusM(),
                Geofence.DEFAULT_RADIUS_M, Geofence.MAX_ACCURACY_M, Geofence.MIN_RADIUS_M, Geofence.MAX_RADIUS_M);
    }

    private static Map<String, Object> map(GeofenceView v) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", String.valueOf(v.enabled()));
        m.put("latitude", String.valueOf(v.latitude()));
        m.put("longitude", String.valueOf(v.longitude()));
        m.put("radius_m", String.valueOf(v.radiusM()));
        return m;
    }
}
