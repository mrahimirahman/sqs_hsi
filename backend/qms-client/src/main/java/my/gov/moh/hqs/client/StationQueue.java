package my.gov.moh.hqs.client;

import com.google.gson.annotations.SerializedName;

/** Response of GET /staff/stations/{stationId}/queue (API-S01). */
public class StationQueue {

    public Station station;
    public Counts counts;
    public QueueEntry[] entries;
    @SerializedName("now_calling")
    public QueueEntry[] nowCalling;
    @SerializedName("updated_at")
    public String updatedAt;

    public static class Station {
        public String id;
        public String name;
        public String type;
        public String status;
        public Double occupancy;
        @SerializedName("virtual_hold")
        public boolean virtualHold;
    }

    public static class Counts {
        public int waiting;
        public int called;
        public int done;
        @SerializedName("no_show")
        public int noShow;
        public int priority;
    }
}
