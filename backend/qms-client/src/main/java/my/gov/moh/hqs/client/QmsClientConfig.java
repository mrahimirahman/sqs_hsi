package my.gov.moh.hqs.client;

/**
 * Connection settings for {@link QmsClient}. In the HIS these come from the {@code spp_integration} row with
 * code {@code QMS} ({@code int_ip} = base URL, {@code int_pwd} = service token), never from the browser.
 */
public class QmsClientConfig {

    private final String baseUrl;
    private final String serviceToken;
    private final int connectTimeoutMillis;
    private final int readTimeoutMillis;

    public QmsClientConfig(String baseUrl, String serviceToken) {
        this(baseUrl, serviceToken, 3000, 10000);
    }

    public QmsClientConfig(String baseUrl, String serviceToken, int connectTimeoutMillis, int readTimeoutMillis) {
        if (baseUrl == null || baseUrl.isEmpty()) {
            throw new IllegalArgumentException("baseUrl is required, e.g. https://qms.hsi.local/api/v1");
        }
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.serviceToken = serviceToken == null ? "" : serviceToken;
        this.connectTimeoutMillis = connectTimeoutMillis;
        this.readTimeoutMillis = readTimeoutMillis;
    }

    public String getBaseUrl() {
        return baseUrl;
    }

    public String getServiceToken() {
        return serviceToken;
    }

    public int getConnectTimeoutMillis() {
        return connectTimeoutMillis;
    }

    public int getReadTimeoutMillis() {
        return readTimeoutMillis;
    }
}
