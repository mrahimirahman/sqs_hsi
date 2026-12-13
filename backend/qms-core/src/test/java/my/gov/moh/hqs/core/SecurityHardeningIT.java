package my.gov.moh.hqs.core;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Security review fixes (13 Dec 2026): device keys reach only their own kind's endpoints, a staff token without stations
 * operates nothing, a staff token cannot attribute actions to a colleague, and responses carry a safe request id.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
class SecurityHardeningIT {

    @org.springframework.boot.test.web.server.LocalServerPort int port;
    private RestClient client;

    @BeforeEach
    void client() {
        client = RestClient.builder().baseUrl("http://localhost:" + port + "/api/v1").build();
    }

    @Test
    void aTvKeyCannotUseTheKioskEndpoints() {
        ResponseEntity<String> r = client.post().uri("/device/kiosk/identify").header("X-Device-Key", "dev-tv-1")
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("mrn", "HSI10255"))
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(r.getStatusCode().value()).isEqualTo(403);
        ResponseEntity<String> kiosk = client.get().uri("/device/displays/tv-1/snapshot").header("X-Device-Key", "dev-kiosk-1")
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(kiosk.getStatusCode().value()).as("a kiosk key cannot read a TV display").isEqualTo(403);
    }

    @Test
    void aStaffTokenWithoutStationsOperatesNothingAndCannotActAsSomeoneElse() {
        String jwt = String.valueOf(client.post().uri("/auth/dev-login").contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("username", "nurse9", "roles", List.of("CLINIC"), "station_ids", List.of()))
                .retrieve().body(Map.class).get("access_token"));
        ResponseEntity<String> queue = client.get().uri("/staff/stations/CLN-ORT/queue").header("Authorization", "Bearer " + jwt)
                .retrieve().onStatus(s -> true, (q, s) -> { }).toEntity(String.class);
        assertThat(queue.getStatusCode().value()).isEqualTo(403);

        Map<?, ?> me = client.get().uri("/staff/me").header("Authorization", "Bearer " + jwt).header("X-Acting-User", "drsiti")
                .header("X-Request-Id", "bad;id").retrieve().body(Map.class);
        assertThat(me.get("acting_user")).as("a colleague's name is ignored").isEqualTo("");
        ResponseEntity<String> withId = client.get().uri("/staff/me").header("Authorization", "Bearer " + jwt).header("X-Request-Id", "bad id")
                .retrieve().toEntity(String.class);
        assertThat(withId.getHeaders().getFirst("X-Request-Id")).doesNotContain(" ");
    }
}
