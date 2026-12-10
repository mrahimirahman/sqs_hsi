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
    @Enumerated(EnumType.STRING)
    @Column(name = "ticket_scope", nullable = false)
    private TicketScope ticketScope = TicketScope.FACILITY;
    @Column(name = "default_location")
    private String defaultLocation;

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
    public TicketScope getTicketScope() { return ticketScope; }
    public String getDefaultLocation() { return defaultLocation; }
}
