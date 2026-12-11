package my.gov.moh.hqs.notify;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** qms-core's integration API (API-I02, API-I03): subscriptions in, delivery outcomes out. Authenticated with the integration key. */
@Component
public class CoreClient {

    public record Subscription(String id, String visitId, String endpoint, String p256dh, String auth, String language, String trackerUrl) {
    }

    private final RestClient client;

    public CoreClient(@Value("${hqs.core.base-url}") String baseUrl, @Value("${hqs.core.integration-key}") String key) {
        this.client = RestClient.builder().baseUrl(baseUrl.replaceAll("/+$", "") + "/api/v1").defaultHeader("X-Integration-Key", key).build();
    }

    @SuppressWarnings("unchecked")
    public List<Subscription> subscriptions(String visitId) {
        List<Map<String, Object>> rows = client.get().uri("/integration/push-subscriptions?visit_id={id}", visitId).retrieve().body(List.class);
        if (rows == null) {
            return List.of();
        }
        return rows.stream().map(r -> new Subscription(s(r.get("id")), s(r.get("visit_id")), s(r.get("endpoint")), s(r.get("p256dh")), s(r.get("auth")),
                s(r.get("language")), s(r.get("tracker_url")))).toList();
    }

    public void outcome(String visitId, String kind, String channel, String status, String subscriptionId, String detail) {
        Map<String, Object> body = new HashMap<>();
        body.put("visit_id", visitId);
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
}
