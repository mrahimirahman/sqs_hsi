package my.gov.moh.hqs.core;

import my.gov.moh.hqs.core.shared.web.ClientIp;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

/** The throttle key is the address Tomcat resolved (RemoteIpValve), never a raw client-supplied header. */
class ClientIpTest {

    @Test
    void usesTheResolvedRemoteAddressNotTheHeader() {
        MockHttpServletRequest r = new MockHttpServletRequest();
        r.setRemoteAddr("203.0.113.7");
        r.addHeader("X-Forwarded-For", "1.2.3.4");
        assertThat(ClientIp.of(r)).isEqualTo("203.0.113.7");
    }
}
