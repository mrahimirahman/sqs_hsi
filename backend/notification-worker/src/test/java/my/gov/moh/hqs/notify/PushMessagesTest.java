package my.gov.moh.hqs.notify;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.LinkedHashMap;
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

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 11);
    private static final String LINK = "https://qms.hsi.moh.gov.my/patient/daftar?lokasi=REG-MAIN&kod=3f9a1c07be";

    private static Map<String, Object> reminder(String date, int count, String linkKind, String link) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("reminder_id", "6b0f5a52-0000-4000-8000-000000000001");
        p.put("service_date", date);
        p.put("appointment_time", "09:30");
        p.put("appointment_count", count);
        p.put("station_id", "CLN-ORT");
        p.put("station_name", Map.of("ms", "Klinik Ortopedik", "en", "Orthopaedic clinic"));
        p.put("facility_name", Map.of("ms", "Hospital Sultan Ismail", "en", "Hospital Sultan Ismail"));
        p.put("link", link);
        p.put("link_kind", linkKind);
        return p;
    }

    @Test
    void appointmentReminderNamesClinicTimeAndThePhoneCheckInLink() {
        Map<String, Object> payload = reminder("2026-12-12", 1, "DAFTAR", LINK);
        PushMessages.Message ms = PushMessages.build("APPOINTMENT_REMINDER", "ms", payload, TODAY);
        PushMessages.Message en = PushMessages.build("APPOINTMENT_REMINDER", "en", payload, TODAY);
        assertThat(ms.title()).isEqualTo("Peringatan temujanji");
        assertThat(ms.body()).isEqualTo("Peringatan: temujanji anda di Klinik Ortopedik esok jam 09:30. Daftar masuk dari telefon: " + LINK);
        assertThat(en.title()).isEqualTo("Appointment reminder");
        assertThat(en.body()).isEqualTo("Reminder: your appointment at Orthopaedic clinic is tomorrow at 09:30. Check in from your phone: " + LINK);
        // push has no length limit; with the full /daftar URL the text is a little over SMS_MAX_CHARS (160), so the SMS
        // channel (deferred) will need the short link form of docs/spec/07 §5
        assertThat(ms.body().length()).isLessThanOrEqualTo(200);
    }

    @Test
    void appointmentReminderVariants() {
        assertThat(PushMessages.build("APPOINTMENT_REMINDER", "ms", reminder("2026-12-12", 2, "DAFTAR", LINK), TODAY).body())
                .startsWith("Peringatan: 2 temujanji anda esok, yang pertama di Klinik Ortopedik jam 09:30.");
        assertThat(PushMessages.build("APPOINTMENT_REMINDER", "ms", reminder("2026-12-12", 1, "LANDING", "https://q.example/patient/"), TODAY).body())
                .endsWith("Buka aplikasi giliran: https://q.example/patient/");
        assertThat(PushMessages.build("APPOINTMENT_REMINDER", "en", reminder("2026-12-14", 1, "DAFTAR", LINK), TODAY).body())
                .contains("is on 14/12/2026 at 09:30");
    }

    @Test
    @SuppressWarnings("unchecked")
    void appointmentReminderCarriesNoIdentityAndOpensTheLink() {
        Map<String, Object> payload = reminder("2026-12-12", 1, "DAFTAR", LINK);
        PushMessages.Message m = PushMessages.build("APPOINTMENT_REMINDER", "ms", payload, TODAY);
        assertThat(m.title() + m.body()).doesNotContain("HSI1", "BIN", "A/P", "MRN");
        Map<String, Object> p = PushMessages.payload(m, "APPOINTMENT_REMINDER", "ms", "r1", LINK);
        Map<String, Object> n = (Map<String, Object>) p.get("notification");
        assertThat(n).containsEntry("tag", "reminder-r1").containsEntry("requireInteraction", false);
        Map<String, Object> click = (Map<String, Object>) ((Map<String, Object>) ((Map<String, Object>) n.get("data")).get("onActionClick")).get("default");
        assertThat(click).containsEntry("url", LINK);
    }

    @Test
    void companionVisitDoneThanksWithoutTheRatingInvitation() {
        Map<String, Object> payload = Map.of("ticket", "C0004");
        PushMessages.Message patient = PushMessages.build("VISIT_DONE", "ms", payload, false);
        PushMessages.Message companionMs = PushMessages.build("VISIT_DONE", "ms", payload, true);
        PushMessages.Message companionEn = PushMessages.build("VISIT_DONE", "en", payload, true);
        assertThat(patient.body()).contains("penilaian");
        assertThat(companionMs.title()).isEqualTo("Lawatan selesai");
        assertThat(companionMs.body()).isEqualTo("Lawatan pesakit telah selesai. Terima kasih.").doesNotContain("penilaian");
        assertThat(companionEn.body()).isEqualTo("The patient's visit is complete. Thank you.").doesNotContainIgnoringCase("rate");
        // other kinds are the same for a companion
        assertThat(PushMessages.build("CALLED", "ms", payload, true)).isEqualTo(PushMessages.build("CALLED", "ms", payload));
    }
}
