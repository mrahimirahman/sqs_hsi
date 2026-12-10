package my.gov.moh.hqs.core.queue;

import my.gov.moh.hqs.core.shared.web.ApiException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** What the counter scanner sends (REQ-43): the slip QR is the tracker URL; staff may type a ticket number instead. */
class ArrivalCodeTest {

    @Test
    void trackerUrlFromTheSlipQrYieldsTheToken() {
        ArrivalCode c = ArrivalCode.parse("https://qms.hsi.gov.my/t/pt_1XNHTFOAak16HrpJbrEITRhrZUGkHG6d");
        assertThat(c.kind()).isEqualTo(ArrivalCode.Kind.TOKEN);
        assertThat(c.value()).isEqualTo("pt_1XNHTFOAak16HrpJbrEITRhrZUGkHG6d");
    }

    @Test
    void queryStringTrailingSlashAndWhitespaceAreIgnored() {
        assertThat(ArrivalCode.parse("  http://localhost:4200/t/pt_abc123/?lang=ms#top \n").value()).isEqualTo("pt_abc123");
        assertThat(ArrivalCode.parse("pt_abc123").value()).isEqualTo("pt_abc123");
    }

    @Test
    void typedTicketNumberIsUpperCased() {
        ArrivalCode c = ArrivalCode.parse("a0003");
        assertThat(c.kind()).isEqualTo(ArrivalCode.Kind.TICKET);
        assertThat(c.value()).isEqualTo("A0003");
        assertThat(ArrivalCode.parse("B001").kind()).isEqualTo(ArrivalCode.Kind.TICKET);
    }

    @Test
    void anythingElseIsRejected() {
        assertThatThrownBy(() -> ArrivalCode.parse("")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ArrivalCode.parse("https://example.com/other")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ArrivalCode.parse("10255")).isInstanceOf(ApiException.class).extracting("code").isEqualTo("VALIDATION");
        assertThatThrownBy(() -> ArrivalCode.parse("ORTHO")).isInstanceOf(ApiException.class);
        // an MRN has the shape of a ticket (letters + digits); it is accepted here and answered 404 by the station lookup
        assertThat(ArrivalCode.parse("HSI10255").kind()).isEqualTo(ArrivalCode.Kind.TICKET);
    }
}
