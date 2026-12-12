package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.shared.web.ClientIp;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

/** The throttle key comes from the address our nginx appended, never from what the client wrote in X-Forwarded-For. */
class ClientIpTest {

    @Test
    void usesTheLastForwardedEntryOrTheSocketAddress() {
        MockHttpServletRequest direct = new MockHttpServletRequest();
        direct.setRemoteAddr("10.0.0.9");
        assertThat(ClientIp.of(direct)).isEqualTo("10.0.0.9");

        MockHttpServletRequest proxied = new MockHttpServletRequest();
        proxied.setRemoteAddr("172.18.0.5");
        proxied.addHeader("X-Forwarded-For", "1.2.3.4, 203.0.113.7");
        assertThat(ClientIp.of(proxied)).as("a spoofed first entry is ignored").isEqualTo("203.0.113.7");
    }
}
