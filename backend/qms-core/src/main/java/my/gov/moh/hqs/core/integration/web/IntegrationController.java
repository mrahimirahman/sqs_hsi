package my.gov.moh.hqs.core.integration.web;

import my.gov.moh.hqs.core.integration.IntegrationMessage;
import my.gov.moh.hqs.core.shared.config.HqsProperties;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

/** API-I01 health, API-A09 integration health, and the served OpenAPI document. */
@RestController
@RequestMapping("/api/v1")
public class IntegrationController {

    private final IntegrationMessage.Repository messages;
    private final HqsProperties props;
    private final Clock clock;

    public IntegrationController(IntegrationMessage.Repository messages, HqsProperties props, Clock clock) {
        this.messages = messages;
        this.props = props;
        this.clock = clock;
    }

    @GetMapping("/integration/health")
    public Map<String, Object> health() {
        return Map.of("status", "UP", "facility", props.getFacility(), "at", Instant.now(clock).toString());
    }

    @GetMapping("/admin/integration/health")
    public Map<String, Object> integrationHealth(Actor actor) {
        Instant now = Instant.now(clock);
        Instant last = messages.latest().map(IntegrationMessage::getReceivedAt).orElse(null);
        String status = last == null ? "UNKNOWN" : Duration.between(last, now).toMinutes() > 10 ? "DISCONNECTED" : "CONNECTED";
        Instant startOfDay = LocalDate.now(clock).atStartOfDay(props.zone()).toInstant();
        Map<String, Integer> counts = new HashMap<>();
        for (Object[] row : messages.countsSince(startOfDay)) {
            counts.put(String.valueOf(row[0]), ((Number) row[1]).intValue());
        }
        Map<String, Object> body = new HashMap<>();
        body.put("status", status);
        body.put("last_message_at", last == null ? null : last.toString());
        body.put("messages_today", counts);
        body.put("dead_letter", messages.countByStatus("DEAD_LETTER"));
        return body;
    }

    @GetMapping(value = "/openapi.yaml", produces = "application/yaml")
    public ResponseEntity<String> openapi() throws IOException {
        String yaml = new ClassPathResource("openapi.yaml").getContentAsString(StandardCharsets.UTF_8);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/yaml")).body(yaml);
    }
}
