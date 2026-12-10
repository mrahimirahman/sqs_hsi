package my.gov.moh.hqs.core.queue;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** Append-only record of every queue command; the source of all KPIs (docs/spec/01 §2.3, §5). */
@Entity
@Table(name = "call_event")
public class CallEvent {

    public enum Type { CALL, RECALL, SKIP, NO_SHOW, SERVE_START, SERVE_END, TRANSFER, HOLD, RELEASE, REINSTATE }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "entry_id", nullable = false)
    private UUID entryId;
    @Column(name = "visit_id", nullable = false)
    private UUID visitId;
    @Column(name = "station_id", nullable = false)
    private String stationId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;
    @Column(name = "staff_id")
    private String staffId;
    @Column(name = "acting_location")
    private String actingLocation;
    @Column(name = "service_point_id")
    private String servicePointId;
    @Column(nullable = false)
    private Instant at;
    private String note;

    protected CallEvent() {
    }

    public CallEvent(QueueEntry e, Type type, String staffId, String actingLocation, Instant at, String note) {
        this.entryId = e.getId();
        this.visitId = e.getVisitId();
        this.stationId = e.getStationId();
        this.type = type;
        this.staffId = staffId;
        this.actingLocation = actingLocation;
        this.servicePointId = e.getServicePointId();
        this.at = at;
        this.note = note;
    }

    public Long getId() { return id; }
    public UUID getEntryId() { return entryId; }
    public UUID getVisitId() { return visitId; }
    public String getStationId() { return stationId; }
    public Type getType() { return type; }
    public String getStaffId() { return staffId; }
    public String getServicePointId() { return servicePointId; }
    public Instant getAt() { return at; }
}
