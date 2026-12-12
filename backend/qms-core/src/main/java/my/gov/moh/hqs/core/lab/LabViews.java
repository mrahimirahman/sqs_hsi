package my.gov.moh.hqs.core.lab;

import my.gov.moh.hqs.core.queue.QueueViews;
import my.gov.moh.hqs.core.visit.PatientRef;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Read models of the lab console (API-S27, API-S28) and the tracker's lab status (API-P03). */
public final class LabViews {

    private LabViews() {
    }

    /** What the lab needs to know about a patient's orders today: test names only, never results. */
    public record LabInfo(List<String> tests, boolean fasting, String priority, boolean waitForResult, String placement,
                          Instant collectedAt, Instant resultReadyAt, boolean fastingPriority) {
    }

    /** A queue entry at the lab with its order details. */
    public record LabEntry(QueueViews.EntryView entry, LabInfo lab) {
    }

    /** A patient whose sample was taken (collected column) or whose result is ready. */
    public record LabCard(UUID visitId, String ticket, PatientRef patient, LabInfo lab) {
    }

    public record Counts(int waiting, int called, int collected, int resultReady) {
    }

    /** API-S27: Menunggu / Dipanggil / Diambil / Keputusan sedia. */
    public record LabBoard(Map<String, Object> station, Counts counts, List<LabEntry> waiting, List<LabEntry> called, List<LabEntry> missed,
                           List<LabCard> collected, List<LabCard> resultReady, String fastingPriorityUntil, Instant updatedAt) {
    }

    /**
     * The tracker's lab status: {@code stage} WAITING, CALLED, COLLECTED or RESULT_READY; {@code awaitingResult} when the
     * clinic waits for the result; {@code nextStation} where to go after the sample, if a step is already live.
     */
    public record TrackerLab(String stage, boolean awaitingResult, boolean fasting, String servicePoint, QueueViews.StationRef nextStation) {
    }
}
