package my.gov.moh.hqs.client;

import com.google.gson.Gson;
import com.google.gson.JsonObject;

/** Raised for HTTP errors (RFC 9457 problem details, spec/04 §7) and network failures (status 0). */
public class QmsClientException extends Exception {

    private final int status;
    private final String code;
    private final String detail;

    public QmsClientException(int status, String code, String detail, Throwable cause) {
        super(status == 0 ? detail : status + " " + code + ": " + detail, cause);
        this.status = status;
        this.code = code;
        this.detail = detail;
    }

    static QmsClientException fromProblem(int status, String body, Gson gson) {
        String code = "HTTP_" + status;
        String detail = body;
        try {
            JsonObject p = gson.fromJson(body, JsonObject.class);
            if (p != null) {
                if (p.has("code")) {
                    code = p.get("code").getAsString();
                }
                if (p.has("detail")) {
                    detail = p.get("detail").getAsString();
                } else if (p.has("title")) {
                    detail = p.get("title").getAsString();
                }
            }
        } catch (RuntimeException ignored) {
            // not a problem document; keep the raw body
        }
        return new QmsClientException(status, code, detail, null);
    }

    /** HTTP status, or 0 when the QMS could not be reached. */
    public int getStatus() {
        return status;
    }

    /** Machine-readable code such as {@code ALREADY_CHECKED_IN} or {@code NETWORK}. */
    public String getCode() {
        return code;
    }

    public String getDetail() {
        return detail;
    }

    public boolean isNetworkError() {
        return status == 0;
    }
}
