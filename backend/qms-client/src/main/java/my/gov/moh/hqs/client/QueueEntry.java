package my.gov.moh.hqs.client;

import com.google.gson.annotations.SerializedName;

/** One entry of a station queue as returned by the staff API (spec/04 API-S01, API-S03). */
public class QueueEntry {

    @SerializedName("entry_id")
    public String entryId;
    public String ticket;
    public String status;
    public boolean eligible;
    public String reason;
    public String category;
    public boolean urgent;
    @SerializedName("call_count")
    public int callCount;
    @SerializedName("waiting_min")
    public Integer waitingMin;
    @SerializedName("appointment_at")
    public String appointmentAt;
    @SerializedName("pharmacy_stage")
    public String pharmacyStage;
    public Patient patient;
    @SerializedName("service_point")
    public ServicePoint servicePoint;
    public JourneyStep[] journey;

    public static class Patient {
        public String name;
        @SerializedName("masked_name")
        public String maskedName;
        public Integer age;
        public String sex;
        public String mrn;
    }

    public static class ServicePoint {
        public String id;
        public String label;
    }

    public static class JourneyStep {
        public String station;
        public String status;
    }
}
