package my.gov.moh.hqs.core.shared.config;

import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;

/** Settings and named constants (docs/spec/02 §1, 07 §1, 08 §1). Bound from {@code hqs.*}. */
@ConfigurationProperties(prefix = "hqs")
@Validated
public class HqsProperties {

    @NotBlank
    private String facility = "HSI";
    private String timezone = "Asia/Kuala_Lumpur";
    private String publicBaseUrl = "http://localhost:4200";
    private final Security security = new Security();
    private final Queue queue = new Queue();
    private final Events events = new Events();
    private final Payment payment = new Payment();
    private final Push push = new Push();
    private final Notifications notifications = new Notifications();

    public ZoneId zone() {
        return ZoneId.of(timezone);
    }

    public String getFacility() { return facility; }
    public void setFacility(String facility) { this.facility = facility; }
    public String getTimezone() { return timezone; }
    public void setTimezone(String timezone) { this.timezone = timezone; }
    public String getPublicBaseUrl() { return publicBaseUrl; }
    public void setPublicBaseUrl(String publicBaseUrl) { this.publicBaseUrl = publicBaseUrl; }
    public Security getSecurity() { return security; }
    public Queue getQueue() { return queue; }
    public Events getEvents() { return events; }
    public Payment getPayment() { return payment; }
    public Push getPush() { return push; }
    public Notifications getNotifications() { return notifications; }

    public static class Security {
        private String jwtSecret;
        private Duration staffJwtTtl = Duration.ofHours(8);
        private boolean devLoginEnabled = false;
        private Map<String, String> deviceKeys = new LinkedHashMap<>();
        private String integrationKey;

        public String getJwtSecret() { return jwtSecret; }
        public void setJwtSecret(String jwtSecret) { this.jwtSecret = jwtSecret; }
        public Duration getStaffJwtTtl() { return staffJwtTtl; }
        public void setStaffJwtTtl(Duration staffJwtTtl) { this.staffJwtTtl = staffJwtTtl; }
        public boolean isDevLoginEnabled() { return devLoginEnabled; }
        public void setDevLoginEnabled(boolean devLoginEnabled) { this.devLoginEnabled = devLoginEnabled; }
        public Map<String, String> getDeviceKeys() { return deviceKeys; }
        public void setDeviceKeys(Map<String, String> deviceKeys) { this.deviceKeys = deviceKeys; }
        public String getIntegrationKey() { return integrationKey; }
        public void setIntegrationKey(String integrationKey) { this.integrationKey = integrationKey; }
    }

    /** Queue constants; names follow docs/spec/02 §1. */
    public static class Queue {
        private double weightStandard = 1.0;      // WEIGHT_STANDARD
        private double weightPriority = 2.0;      // WEIGHT_PRIORITY
        private int maxCalls = 3;                 // MAX_CALLS
        private int callTimeoutMin = 3;           // CALL_TIMEOUT_MIN
        private int fiveLeftThreshold = 5;        // FIVE_LEFT_THRESHOLD
        private double holdOn = 0.90;             // HOLD_ON
        private double holdOff = 0.85;            // HOLD_OFF
        private int maxHoldMin = 20;              // MAX_HOLD_MIN
        private int checkInWindowMin = 60;        // CHECK_IN_WINDOW_MIN
        private double estimateAlpha = 0.3;       // ESTIMATE_ALPHA
        private int estimateWindow = 20;          // ESTIMATE_WINDOW
        private int predictionHistoryWeeks = 8;   // PREDICTION_HISTORY_WEEKS: weeks of history in station_wait_profile (§7.1)
        private int predictionMinSamples = 5;     // PREDICTION_MIN_SAMPLES: today's served entries at which live and history weigh equally
        private int projectionTickSec = 30;       // PROJECTION_TICK_SEC
        private int autoNoShowSweepSec = 30;      // AUTO_NO_SHOW_SWEEP_SEC: how often the automatic no-show rule runs

        public double getWeightStandard() { return weightStandard; }
        public void setWeightStandard(double v) { this.weightStandard = v; }
        public double getWeightPriority() { return weightPriority; }
        public void setWeightPriority(double v) { this.weightPriority = v; }
        public int getMaxCalls() { return maxCalls; }
        public void setMaxCalls(int v) { this.maxCalls = v; }
        public int getCallTimeoutMin() { return callTimeoutMin; }
        public void setCallTimeoutMin(int v) { this.callTimeoutMin = v; }
        public int getFiveLeftThreshold() { return fiveLeftThreshold; }
        public void setFiveLeftThreshold(int v) { this.fiveLeftThreshold = v; }
        public double getHoldOn() { return holdOn; }
        public void setHoldOn(double v) { this.holdOn = v; }
        public double getHoldOff() { return holdOff; }
        public void setHoldOff(double v) { this.holdOff = v; }
        public int getMaxHoldMin() { return maxHoldMin; }
        public void setMaxHoldMin(int v) { this.maxHoldMin = v; }
        public int getCheckInWindowMin() { return checkInWindowMin; }
        public void setCheckInWindowMin(int v) { this.checkInWindowMin = v; }
        public double getEstimateAlpha() { return estimateAlpha; }
        public void setEstimateAlpha(double v) { this.estimateAlpha = v; }
        public int getEstimateWindow() { return estimateWindow; }
        public void setEstimateWindow(int v) { this.estimateWindow = v; }
        public int getPredictionHistoryWeeks() { return predictionHistoryWeeks; }
        public void setPredictionHistoryWeeks(int v) { this.predictionHistoryWeeks = v; }
        public int getPredictionMinSamples() { return predictionMinSamples; }
        public void setPredictionMinSamples(int v) { this.predictionMinSamples = v; }
        public int getProjectionTickSec() { return projectionTickSec; }
        public void setProjectionTickSec(int v) { this.projectionTickSec = v; }
        public int getAutoNoShowSweepSec() { return autoNoShowSweepSec; }
        public void setAutoNoShowSweepSec(int v) { this.autoNoShowSweepSec = v; }
    }

    public static class Events {
        private String outboundExchange = "qms.events";
        private String inboundExchange = "his.events";
        private String inboundQueue = "qms-core.his-events";
        private int sseRetentionHours = 24;

        public String getOutboundExchange() { return outboundExchange; }
        public void setOutboundExchange(String v) { this.outboundExchange = v; }
        public String getInboundExchange() { return inboundExchange; }
        public void setInboundExchange(String v) { this.inboundExchange = v; }
        public String getInboundQueue() { return inboundQueue; }
        public void setInboundQueue(String v) { this.inboundQueue = v; }
        public int getSseRetentionHours() { return sseRetentionHours; }
        public void setSseRetentionHours(int v) { this.sseRetentionHours = v; }
    }

    /** Self-check-in with payment (docs/spec/13 §7). {@code mode} http calls the HIS service and iPayment; fake keeps both in process. */
    public static class Payment {
        private String mode = "http";
        private String hisApiBaseUrl = "http://localhost:8081/mock/his-api";
        private String ipaymentBaseUrl = "http://localhost:8081/mock/ipayment";
        private String ipaymentSecret = "dev-ipayment-secret";
        private String callbackBaseUrl = "http://localhost:8080";    // how the gateway reaches qms-core
        private int timeoutMin = 15;                                  // PAYMENT_TIMEOUT_MIN
        private int requerySec = 30;                                  // PAYMENT_REQUERY_SEC
        private int maxAttempts = 3;                                  // PAYMENT_MAX_ATTEMPTS (HIS-02 retries)
        private java.util.List<String> selfServiceCategories = java.util.List.of("CITIZEN");   // OQ-23 default

        public String getMode() { return mode; }
        public void setMode(String v) { this.mode = v; }
        public String getHisApiBaseUrl() { return hisApiBaseUrl; }
        public void setHisApiBaseUrl(String v) { this.hisApiBaseUrl = v; }
        public String getIpaymentBaseUrl() { return ipaymentBaseUrl; }
        public void setIpaymentBaseUrl(String v) { this.ipaymentBaseUrl = v; }
        public String getIpaymentSecret() { return ipaymentSecret; }
        public void setIpaymentSecret(String v) { this.ipaymentSecret = v; }
        public String getCallbackBaseUrl() { return callbackBaseUrl; }
        public void setCallbackBaseUrl(String v) { this.callbackBaseUrl = v; }
        public int getTimeoutMin() { return timeoutMin; }
        public void setTimeoutMin(int v) { this.timeoutMin = v; }
        public int getRequerySec() { return requerySec; }
        public void setRequerySec(int v) { this.requerySec = v; }
        public int getMaxAttempts() { return maxAttempts; }
        public void setMaxAttempts(int v) { this.maxAttempts = v; }
        public java.util.List<String> getSelfServiceCategories() { return selfServiceCategories; }
        public void setSelfServiceCategories(java.util.List<String> v) { this.selfServiceCategories = v; }
    }

    /** Web Push (docs/spec/07 §2): the VAPID public key the patient app subscribes with; the private key lives in the notification-worker only. */
    public static class Push {
        private String vapidPublicKey;
        private String vapidSubject = "mailto:qms@hsi.moh.gov.my";

        public String getVapidPublicKey() { return vapidPublicKey; }
        public void setVapidPublicKey(String v) { this.vapidPublicKey = v; }
        public String getVapidSubject() { return vapidSubject; }
        public void setVapidSubject(String v) { this.vapidSubject = v; }
    }

    /** Notification constants (docs/spec/07 §1) used by qms-core's reminder job; delivery itself is in the notification-worker. */
    public static class Notifications {
        private java.time.LocalTime reminderHour = java.time.LocalTime.of(9, 0);       // REMINDER_HOUR
        private java.time.LocalTime quietHoursStart = java.time.LocalTime.of(22, 0);   // QUIET_HOURS start
        private java.time.LocalTime quietHoursEnd = java.time.LocalTime.of(7, 0);      // QUIET_HOURS end
        private int reminderTickSec = 600;                                             // how often the job checks whether it is due
        private int subscriptionRetentionDays = 180;                                   // patient-level push subscriptions unused this long are purged

        public java.time.LocalTime getReminderHour() { return reminderHour; }
        public void setReminderHour(java.time.LocalTime v) { this.reminderHour = v; }
        public java.time.LocalTime getQuietHoursStart() { return quietHoursStart; }
        public void setQuietHoursStart(java.time.LocalTime v) { this.quietHoursStart = v; }
        public java.time.LocalTime getQuietHoursEnd() { return quietHoursEnd; }
        public void setQuietHoursEnd(java.time.LocalTime v) { this.quietHoursEnd = v; }
        public int getReminderTickSec() { return reminderTickSec; }
        public void setReminderTickSec(int v) { this.reminderTickSec = v; }
        public int getSubscriptionRetentionDays() { return subscriptionRetentionDays; }
        public void setSubscriptionRetentionDays(int v) { this.subscriptionRetentionDays = v; }
    }
}
