package my.gov.moh.hqs.client;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;

/**
 * Java 8 client for the QMS staff API, for use from Vaadin 7 screens inside HIS@KKM.
 *
 * <p>Every call carries the service credential plus the acting staff user and location taken from the HIS
 * session (spec/08 §2). Commands carry an {@code Idempotency-Key}; callers may supply their own to make a retry
 * safe. The client uses only {@link HttpURLConnection} and Gson so it adds nothing to the HIS classpath that
 * could clash with its JDK 8 stack (NFR-17).
 */
public class QmsClient {

    private final QmsClientConfig config;
    private final Gson gson;

    public QmsClient(QmsClientConfig config) {
        this.config = config;
        this.gson = new GsonBuilder().create();
    }

    // ---- session ------------------------------------------------------------------------------------------

    /** GET /staff/me: identity and roles the QMS resolved for the acting user. */
    public JsonObject me(StaffContext staff) throws QmsClientException {
        return request("GET", "/staff/me", null, staff, null);
    }

    // ---- queue reads --------------------------------------------------------------------------------------

    /** GET /staff/stations/{stationId}/queue (API-S01): ordered queue with eligibility and labels. */
    public StationQueue stationQueue(String stationId, StaffContext staff) throws QmsClientException {
        JsonObject json = request("GET", "/staff/stations/" + enc(stationId) + "/queue", null, staff, null);
        return gson.fromJson(json, StationQueue.class);
    }

    // ---- queue commands (API-S03..S08, S17) ----------------------------------------------------------------

    /** POST /staff/service-points/{spId}/call-next (API-S03). Returns null when nobody is eligible (204). */
    public QueueEntry callNext(String servicePointId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        JsonObject json = request("POST", "/staff/service-points/" + enc(servicePointId) + "/call-next", "{}", staff, idempotencyKey);
        return json == null ? null : gson.fromJson(json.getAsJsonObject("entry"), QueueEntry.class);
    }

    public QueueEntry recall(String entryId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        return entryCommand(entryId, "recall", "{}", staff, idempotencyKey);
    }

    public QueueEntry skip(String entryId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        return entryCommand(entryId, "skip", "{}", staff, idempotencyKey);
    }

    public QueueEntry noShow(String entryId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        return entryCommand(entryId, "no-show", "{}", staff, idempotencyKey);
    }

    public QueueEntry serveStart(String entryId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        return entryCommand(entryId, "serve-start", "{}", staff, idempotencyKey);
    }

    public QueueEntry serveComplete(String entryId, StaffContext staff, String idempotencyKey) throws QmsClientException {
        return entryCommand(entryId, "serve-complete", "{}", staff, idempotencyKey);
    }

    /** POST /staff/pharmacy/entries/{entryId}/stage (API-S17): SCREENING, PREPARATION or READY. */
    public QueueEntry pharmacyStage(String entryId, String stage, StaffContext staff, String idempotencyKey) throws QmsClientException {
        JsonObject body = new JsonObject();
        body.addProperty("stage", stage);
        JsonObject json = request("POST", "/staff/pharmacy/entries/" + enc(entryId) + "/stage", gson.toJson(body), staff, idempotencyKey);
        return json == null ? null : gson.fromJson(json.getAsJsonObject("entry"), QueueEntry.class);
    }

    private QueueEntry entryCommand(String entryId, String command, String body, StaffContext staff, String idempotencyKey) throws QmsClientException {
        JsonObject json = request("POST", "/staff/entries/" + enc(entryId) + "/" + command, body, staff, idempotencyKey);
        return json == null ? null : gson.fromJson(json.getAsJsonObject("entry"), QueueEntry.class);
    }

    // ---- transport ----------------------------------------------------------------------------------------

    private JsonObject request(String method, String path, String body, StaffContext staff, String idempotencyKey) throws QmsClientException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(config.getBaseUrl() + path);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(config.getConnectTimeoutMillis());
            conn.setReadTimeout(config.getReadTimeoutMillis());
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + config.getServiceToken());
            conn.setRequestProperty("Accept-Language", staff != null && staff.getLanguage() != null ? staff.getLanguage() : "ms");
            if (staff != null) {
                conn.setRequestProperty("X-Acting-User", staff.getUserId());
                if (staff.getLocation() != null) {
                    conn.setRequestProperty("X-Acting-Location", staff.getLocation());
                }
            }
            if ("POST".equals(method) || "PUT".equals(method)) {
                conn.setRequestProperty("Idempotency-Key", idempotencyKey != null ? idempotencyKey : UUID.randomUUID().toString());
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setDoOutput(true);
                byte[] bytes = (body == null ? "{}" : body).getBytes(StandardCharsets.UTF_8);
                OutputStream out = conn.getOutputStream();
                try {
                    out.write(bytes);
                } finally {
                    out.close();
                }
            }
            int status = conn.getResponseCode();
            if (status == 204) {
                return null;
            }
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = in == null ? "" : readAll(in);
            if (status >= 400) {
                throw QmsClientException.fromProblem(status, text, gson);
            }
            return text.isEmpty() ? new JsonObject() : gson.fromJson(text, JsonObject.class);
        } catch (IOException e) {
            throw new QmsClientException(0, "NETWORK", "QMS unreachable: " + e.getMessage(), e);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String readAll(InputStream in) throws IOException {
        try {
            java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int n;
            while ((n = in.read(chunk)) > 0) {
                buf.write(chunk, 0, n);
            }
            return new String(buf.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            in.close();
        }
    }

    private static String enc(String s) {
        try {
            return java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20");
        } catch (java.io.UnsupportedEncodingException e) {
            return s;
        }
    }

    /** Builds a staff context from the values the HIS keeps in its Vaadin session. */
    public static StaffContext staff(String uidUserid, String sessionLocation, String language) {
        return new StaffContext(uidUserid, sessionLocation, language, Collections.<String>emptyList());
    }
}
