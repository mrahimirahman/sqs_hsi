package my.gov.moh.hqs.notify;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PushMessagesTest {

    @Test
    void calledMessageNamesTheRoomAndStationInThePatientsLanguage() {
        Map<String, Object> payload = Map.of("ticket", "C0004", "service_point_label", "Bilik 3",
                "station_name", Map.of("ms", "Klinik Perubatan", "en", "Medical clinic"));
        PushMessages.Message ms = PushMessages.build("CALLED", "ms", payload);
        PushMessages.Message en = PushMessages.build("CALLED", "en", payload);
        assertThat(ms.title()).isEqualTo("Giliran anda sekarang · C0004");
        assertThat(ms.body()).isEqualTo("Sila ke Bilik 3 · Klinik Perubatan.");
        assertThat(en.body()).isEqualTo("Please go to Bilik 3 · Medical clinic.");
    }

    @Test
    void fiveLeftCarriesTheCountAndEstimateOnly() {
        PushMessages.Message m = PushMessages.build("FIVE_LEFT", "ms", Map.of("ticket", "A0031", "ahead", 4, "estimate_min", 12,
                "station_name", Map.of("ms", "Klinik Ortopedik", "en", "Orthopaedic clinic")));
        assertThat(m.title()).isEqualTo("Tinggal 4 di depan anda · A0031");
        assertThat(m.body()).isEqualTo("Sila kembali ke Klinik Ortopedik. Anggaran 12 minit.");
        assertThat(m.title() + m.body()).doesNotContain("HSI1", "BIN", "A/P");
    }

    @Test
    @SuppressWarnings("unchecked")
    void payloadIsTheAngularServiceWorkerShapeWithAClickTarget() {
        Map<String, Object> p = PushMessages.payload(new PushMessages.Message("t", "b"), "CALLED", "ms", "v1", "https://q.example/t/pt_x");
        Map<String, Object> n = (Map<String, Object>) p.get("notification");
        assertThat(n).containsEntry("title", "t").containsEntry("tag", "visit-v1").containsEntry("requireInteraction", true);
        Map<String, Object> data = (Map<String, Object>) n.get("data");
        Map<String, Object> click = (Map<String, Object>) ((Map<String, Object>) data.get("onActionClick")).get("default");
        assertThat(click).containsEntry("operation", "openWindow").containsEntry("url", "https://q.example/t/pt_x");
    }
}
