package my.gov.moh.hqs.adapter.mock;

import my.gov.moh.hqs.adapter.events.EventPublisher;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The mock HIS emits lab orders (MSG-04 with the V16 lab fields) and lab results (MSG-09). */
class MockLabOrderTest {

    private EventPublisher publisher;
    private MockHisController controller;

    @BeforeEach
    void setUp() {
        publisher = mock(EventPublisher.class);
        when(publisher.publish(anyString(), anyString(), anyString(), any())).thenAnswer(inv -> Map.of("type", inv.getArgument(0), "payload", inv.getArgument(3)));
        controller = new MockHisController(publisher, new OutboundRecorder());
    }

    @Test
    @SuppressWarnings("unchecked")
    void labOrderCarriesTestsFastingPreClinicAndPriority() {
        controller.labOrder(new MockHisController.LabOrderEmit("HSI10262", "LAB-9001", "APPT-A1033",
                List.of(Map.of("code", "FBC", "name", "Full blood count"), "HBA1C"), true, true, null, "urgent", null, "2026-12-14"));
        ArgumentCaptor<Map<String, Object>> payload = ArgumentCaptor.forClass(Map.class);
        verify(publisher).publish(eq("his.lab.ordered"), eq("ORM_O01"), eq("ORM-LAB-9001"), payload.capture());
        Map<String, Object> p = payload.getValue();
        assertThat(p).containsEntry("his_order_id", "LAB-9001").containsEntry("mrn", "HSI10262").containsEntry("station_his_code", "LAB-OPD")
                .containsEntry("fasting", true).containsEntry("pre_clinic", true).containsEntry("priority", "URGENT")
                .containsEntry("his_appt_id", "APPT-A1033").containsEntry("service_date", "2026-12-14").containsKey("ordered_at");
        assertThat(p).doesNotContainKey("wait_for_result");
        assertThat((List<Map<String, Object>>) p.get("tests")).containsExactly(
                Map.of("code", "FBC", "name", "Full blood count"), Map.of("code", "HBA1C", "name", "HBA1C"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void labOrderWithoutTestsUsesTheFixturePairAndLeavesThePlacementToTheQms() {
        controller.labOrder(new MockHisController.LabOrderEmit("HSI10255", null, null, null, null, null, null, null, null, null));
        ArgumentCaptor<Map<String, Object>> payload = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<String> txn = ArgumentCaptor.forClass(String.class);
        verify(publisher).publish(eq("his.lab.ordered"), eq("ORM_O01"), txn.capture(), payload.capture());
        Map<String, Object> p = payload.getValue();
        assertThat(txn.getValue()).startsWith("ORM-LAB-");
        assertThat(p).containsEntry("fasting", false).containsEntry("priority", "ROUTINE").doesNotContainKey("pre_clinic").doesNotContainKey("service_date");
        assertThat((List<Map<String, Object>>) p.get("tests")).extracting(t -> t.get("code")).containsExactly("FBS", "LIPID");
    }

    @Test
    @SuppressWarnings("unchecked")
    void labResultPublishesResultReadyWithoutValues() {
        controller.labResult(new MockHisController.LabResultEmit("LAB-9001"));
        ArgumentCaptor<Map<String, Object>> payload = ArgumentCaptor.forClass(Map.class);
        verify(publisher).publish(eq("his.lab.result_ready"), eq("ORU_R01"), eq("ORU-LAB-9001"), payload.capture());
        assertThat(payload.getValue()).containsOnlyKeys("his_order_id", "result_ready_at").containsEntry("his_order_id", "LAB-9001");
    }

    @Test
    void endpointsBindTheJsonBody() throws Exception {
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
        mvc.perform(post("/mock/emit/lab-order").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"mrn\":\"HSI10262\",\"apptId\":\"APPT-A1033\",\"tests\":[\"FBC\"],\"fasting\":true,\"priority\":\"ROUTINE\"}"))
                .andExpect(status().isOk());
        mvc.perform(post("/mock/emit/lab-result").contentType(MediaType.APPLICATION_JSON).content("{\"orderId\":\"LAB-1\"}"))
                .andExpect(status().isOk());
        verify(publisher).publish(eq("his.lab.ordered"), eq("ORM_O01"), anyString(), any());
        verify(publisher).publish(eq("his.lab.result_ready"), eq("ORU_R01"), eq("ORU-LAB-1"), any());
    }
}
