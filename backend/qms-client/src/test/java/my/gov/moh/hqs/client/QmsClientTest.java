package my.gov.moh.hqs.client;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/** Runs on Java 8 against the JDK's built-in HTTP server; no Spring on the classpath (NFR-17). */
public class QmsClientTest {

    private HttpServer server;
    private QmsClient client;
    private final AtomicReference<String> lastActingUser = new AtomicReference<String>();
    private final AtomicReference<String> lastIdempotencyKey = new AtomicReference<String>();

    @Before
    public void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/staff/service-points/sp-ort-3/call-next", new Handler(200,
                "{\"entry\":{\"entry_id\":\"e1\",\"ticket\":\"P0024\",\"status\":\"CALLED\",\"call_count\":1,"
                        + "\"patient\":{\"name\":\"AHMAD SABRI BIN YUSOF\",\"age\":68,\"sex\":\"M\",\"mrn\":\"HSI10241\"},"
                        + "\"service_point\":{\"id\":\"sp-ort-3\",\"label\":\"Room 3\"}}}"));
        server.createContext("/api/v1/staff/service-points/sp-empty/call-next", new Handler(204, ""));
        server.createContext("/api/v1/staff/entries/e1/recall", new Handler(409,
                "{\"type\":\"about:blank\",\"title\":\"Conflict\",\"status\":409,\"code\":\"MAX_CALLS_REACHED\",\"detail\":\"3 calls already made\"}"));
        server.createContext("/api/v1/staff/stations/CLN-ORT/queue", new Handler(200,
                "{\"station\":{\"id\":\"CLN-ORT\",\"name\":\"Orthopaedic clinic\"},\"counts\":{\"waiting\":2,\"called\":1,\"done\":18,\"no_show\":2,\"priority\":1},"
                        + "\"entries\":[{\"entry_id\":\"e2\",\"ticket\":\"A1024\",\"status\":\"WAITING\",\"eligible\":true}]}"));
        server.start();
        client = new QmsClient(new QmsClientConfig("http://127.0.0.1:" + server.getAddress().getPort() + "/api/v1/", "svc-token"));
    }

    @After
    public void stop() {
        server.stop(0);
    }

    @Test
    public void callNextReturnsEntryAndSendsActingUserAndIdempotencyKey() throws Exception {
        QueueEntry entry = client.callNext("sp-ort-3", QmsClient.staff("drsiti", "ORT-R3", "ms"), "key-1");
        assertNotNull(entry);
        assertEquals("P0024", entry.ticket);
        assertEquals("CALLED", entry.status);
        assertEquals("Room 3", entry.servicePoint.label);
        assertEquals("drsiti", lastActingUser.get());
        assertEquals("key-1", lastIdempotencyKey.get());
    }

    @Test
    public void callNextReturnsNullWhenNobodyEligible() throws Exception {
        assertNull(client.callNext("sp-empty", QmsClient.staff("drsiti", null, null), null));
        assertNotNull("a key is generated when none is given", lastIdempotencyKey.get());
    }

    @Test
    public void problemDetailsBecomeTypedException() throws Exception {
        try {
            client.recall("e1", QmsClient.staff("drsiti", "ORT-R3", "ms"), null);
            fail("expected 409");
        } catch (QmsClientException e) {
            assertEquals(409, e.getStatus());
            assertEquals("MAX_CALLS_REACHED", e.getCode());
            assertTrue(e.getDetail().contains("3 calls"));
        }
    }

    @Test
    public void stationQueueIsParsed() throws Exception {
        StationQueue q = client.stationQueue("CLN-ORT", QmsClient.staff("nurse1", "ORT-R3", "en"));
        assertEquals("CLN-ORT", q.station.id);
        assertEquals(2, q.counts.waiting);
        assertEquals(1, q.entries.length);
        assertEquals("A1024", q.entries[0].ticket);
    }

    @Test
    public void networkFailureIsStatusZero() {
        QmsClient dead = new QmsClient(new QmsClientConfig("http://127.0.0.1:1/api/v1", "x", 300, 300));
        try {
            dead.me(QmsClient.staff("u", null, null));
            fail("expected network error");
        } catch (QmsClientException e) {
            assertTrue(e.isNetworkError());
            assertEquals("NETWORK", e.getCode());
        }
    }

    private class Handler implements com.sun.net.httpserver.HttpHandler {
        private final int status;
        private final String body;

        Handler(int status, String body) {
            this.status = status;
            this.body = body;
        }

        @Override
        public void handle(HttpExchange ex) throws IOException {
            lastActingUser.set(ex.getRequestHeaders().getFirst("X-Acting-User"));
            lastIdempotencyKey.set(ex.getRequestHeaders().getFirst("Idempotency-Key"));
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(status, status == 204 ? -1 : bytes.length);
            if (status != 204) {
                OutputStream out = ex.getResponseBody();
                out.write(bytes);
                out.close();
            }
            ex.close();
        }
    }
}
