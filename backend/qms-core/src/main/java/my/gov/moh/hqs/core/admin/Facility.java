package my.gov.moh.hqs.core.admin;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.ZoneId;

@Entity
@Table(name = "facility")
public class Facility {

    public enum TicketScope { FACILITY, STATION }

    @Id
    private String code;
    @Column(name = "name_en", nullable = false)
    private String nameEn;
    @Column(name = "name_bm", nullable = false)
    private String nameBm;
    @Column(nullable = false)
    private String timezone;
    @Column(name = "geofence_lat")
    private Double geofenceLat;
    @Column(name = "geofence_lng")
    private Double geofenceLng;
    @Column(name = "geofence_radius_m", nullable = false)
    private int geofenceRadiusM = 300;
    /** Phone check-in by location (V13, API-A24); off until the centre is confirmed. */
    @Column(name = "geofence_enabled", nullable = false)
    private boolean geofenceEnabled;
    @Enumerated(EnumType.STRING)
    @Column(name = "ticket_scope", nullable = false)
    private TicketScope ticketScope = TicketScope.FACILITY;
    @Column(name = "default_location")
    private String defaultLocation;
    /** The day-before appointment reminder job (V12); on by default until the API-A05 settings screen exists. */
    @Column(name = "reminders_enabled", nullable = false)
    private boolean remindersEnabled = true;

    protected Facility() {
    }

    /** Admin change (API-A01): default issuing location and numbering scope. */
    public void configureNumbering(String defaultLocation, TicketScope ticketScope) {
        if (defaultLocation != null) {
            this.defaultLocation = defaultLocation.isBlank() ? null : defaultLocation;
        }
        if (ticketScope != null) {
            this.ticketScope = ticketScope;
        }
    }

    /** Admin change (API-A24): the geofence centre, radius and switch. Validated by the caller. */
    public void configureGeofence(Double lat, Double lng, int radiusM, boolean enabled) {
        this.geofenceLat = lat;
        this.geofenceLng = lng;
        this.geofenceRadiusM = radiusM;
        this.geofenceEnabled = enabled;
    }

    public ZoneId zone() {
        return ZoneId.of(timezone);
    }

    public String getCode() { return code; }
    public String getNameEn() { return nameEn; }
    public String getNameBm() { return nameBm; }
    public String getTimezone() { return timezone; }
    public Double getGeofenceLat() { return geofenceLat; }
    public Double getGeofenceLng() { return geofenceLng; }
    public int getGeofenceRadiusM() { return geofenceRadiusM; }
    public boolean isGeofenceEnabled() { return geofenceEnabled; }
    public TicketScope getTicketScope() { return ticketScope; }
    public String getDefaultLocation() { return defaultLocation; }
    public boolean isRemindersEnabled() { return remindersEnabled; }
    public void setRemindersEnabled(boolean remindersEnabled) { this.remindersEnabled = remindersEnabled; }
}
