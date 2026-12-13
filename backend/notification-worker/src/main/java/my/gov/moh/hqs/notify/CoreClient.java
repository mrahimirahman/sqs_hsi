package my.gov.moh.hqs.notify;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** qms-core's integration API (API-I02, API-I03, API-I04): subscriptions in, delivery outcomes out. Authenticated with the integration key. */
@Component
public class CoreClient {

    /** {@code companion}: the browser follows the visit through a companion link (API-I02 {@code companion}). */
    public record Subscription(String id, String visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl,
                               boolean companion) {
    }

    private final RestClient client;

    public CoreClient(@Value("${hqs.core.base-url}") String baseUrl, @Value("${hqs.core.integration-key}") String key) {
        this.client = RestClient.builder().baseUrl(baseUrl.replaceAll("/+$", "") + "/api/v1").defaultHeader("X-Integration-Key", key)
                .requestFactory(timeouts()).build();
    }

    @SuppressWarnings("unchecked")
    public List<Subscription> subscriptions(String visitId) {
        List<Map<String, Object>> rows = client.get().uri("/integration/push-subscriptions?visit_id={id}", visitId).retrieve().body(List.class);
        if (rows == null) {
            return List.of();
        }
        return rows.stream().map(r -> new Subscription(s(r.get("id")), s(r.get("visit_id")), s(r.get("endpoint")), s(r.get("p256dh")), s(r.get("auth")),
                s(r.get("language")), s(r.get("tracker_url")), Boolean.TRUE.equals(r.get("companion")))).toList();
    }

    /** API-I04: the patient-level subscriptions (API-P17) an appointment reminder goes to; looked up by reminder id, no patient id. */
    @SuppressWarnings("unchecked")
    public List<Subscription> reminderSubscriptions(String reminderId) {
        List<Map<String, Object>> rows = client.get().uri("/integration/reminder-subscriptions?reminder_id={id}", reminderId).retrieve().body(List.class);
        if (rows == null) {
            return List.of();
        }
        return rows.stream().map(r -> new Subscription(s(r.get("id")), null, s(r.get("endpoint")), s(r.get("p256dh")), s(r.get("auth")),
                s(r.get("language")), null, false)).toList();
    }

    public void outcome(String visitId, String kind, String channel, String status, String subscriptionId, String detail) {
        outcome(visitId, null, kind, channel, status, subscriptionId, detail);
    }

    /** API-I03; an appointment reminder reports {@code reminder_id} instead of {@code visit_id}. */
    public void outcome(String visitId, String reminderId, String kind, String channel, String status, String subscriptionId, String detail) {
        Map<String, Object> body = new HashMap<>();
        body.put("visit_id", visitId);
        body.put("reminder_id", reminderId);
        body.put("kind", kind);
        body.put("channel", channel);
        body.put("status", status);
        body.put("subscription_id", subscriptionId);
        body.put("detail", detail);
        client.post().uri("/integration/notifications").contentType(MediaType.APPLICATION_JSON).body(body).retrieve().toBodilessEntity();
    }

    private static String s(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    /** Bounded calls to qms-core so a slow core never stalls the consumer thread (architecture review, 13 Dec 2026). */
    private static org.springframework.http.client.SimpleClientHttpRequestFactory timeouts() {
        org.springframework.http.client.SimpleClientHttpRequestFactory f = new org.springframework.http.client.SimpleClientHttpRequestFactory();
        f.setConnectTimeout(java.time.Duration.ofSeconds(3));
        f.setReadTimeout(java.time.Duration.ofSeconds(10));
        return f;
    }
}
