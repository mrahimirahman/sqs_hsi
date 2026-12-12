package my.gov.moh.hqs.core.visit;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embeddable;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * What the lab queue needs on top of a LAB {@link HisOrder} (MSG-04, V16): the tests to draw (codes and names only),
 * fasting, whether the clinic waits for the result, the journey placement and the collection / result-ready times.
 * Shares the id of its HisOrder.
 */
@Entity
@Table(name = "lab_order")
public class LabOrder {

    public enum Placement { BEFORE_CLINIC, AFTER_CLINIC }

    public enum Priority { ROUTINE, URGENT }

    /** One test of the order: code and display name, never a value or result. */
    @Embeddable
    public record Test(@Column(name = "code", nullable = false) String code, @Column(name = "name", nullable = false) String name) {
    }

    @Id
    private UUID id;
    @Column(nullable = false)
    private boolean fasting;
    @Column(name = "pre_clinic")
    private Boolean preClinic;
    @Column(name = "wait_for_result", nullable = false)
    private boolean waitForResult;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Priority priority = Priority.ROUTINE;
    @Column(name = "his_appt_id")
    private String hisApptId;
    @Enumerated(EnumType.STRING)
    private Placement placement;
    @Column(name = "collected_at")
    private Instant collectedAt;
    @Column(name = "collected_by")
    private String collectedBy;
    @Column(name = "result_ready_at")
    private Instant resultReadyAt;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "lab_order_test", joinColumns = @JoinColumn(name = "lab_order_id"))
    @OrderColumn(name = "seq")
    private List<Test> tests = new ArrayList<>();

    protected LabOrder() {
    }

    public LabOrder(UUID hisOrderId, Instant now) {
        this.id = hisOrderId;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** MSG-04 details; a repeated ORM replaces the tests and flags but keeps placement, collection and result. */
    public void update(List<Test> tests, boolean fasting, Boolean preClinic, Boolean waitForResult, Priority priority, String hisApptId, Instant now) {
        this.tests.clear();
        if (tests != null) {
            this.tests.addAll(tests);
        }
        this.fasting = fasting;
        this.preClinic = preClinic;
        // the clinic waits for the result of a pre-clinic test unless the HIS says otherwise
        this.waitForResult = waitForResult != null ? waitForResult : Boolean.TRUE.equals(preClinic);
        this.priority = priority == null ? Priority.ROUTINE : priority;
        this.hisApptId = hisApptId;
        this.updatedAt = now;
    }

    public void place(Placement placement, Instant now) {
        this.placement = placement;
        this.updatedAt = now;
    }

    /** Sample taken (lab step DONE). Keeps the first time. */
    public boolean collect(String by, Instant now) {
        if (collectedAt != null) {
            return false;
        }
        this.collectedAt = now;
        this.collectedBy = by;
        this.updatedAt = now;
        return true;
    }

    /** MSG-09: the HIS reports the result ready. Keeps the first time. */
    public boolean resultReady(Instant at, Instant now) {
        if (resultReadyAt != null) {
            return false;
        }
        this.resultReadyAt = at == null ? now : at;
        this.updatedAt = now;
        return true;
    }

    /** The clinic must wait: the result is needed before the doctor and has not arrived. */
    public boolean isAwaitingResult() {
        return waitForResult && resultReadyAt == null;
    }

    public UUID getId() { return id; }
    public boolean isFasting() { return fasting; }
    public Boolean getPreClinic() { return preClinic; }
    public boolean isWaitForResult() { return waitForResult; }
    public Priority getPriority() { return priority; }
    public String getHisApptId() { return hisApptId; }
    public Placement getPlacement() { return placement; }
    public Instant getCollectedAt() { return collectedAt; }
    public String getCollectedBy() { return collectedBy; }
    public Instant getResultReadyAt() { return resultReadyAt; }
    public List<Test> getTests() { return tests; }
}
