package my.gov.moh.hqs.core.queue;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Ticket format per series width (docs/spec/02 §8.3, EC-06). */
class TicketFormatTest {

    @Test
    void padsToTheSeriesWidthAndGrowsInsteadOfWrapping() {
        assertThat(TicketAllocator.format("A", 4, 24)).isEqualTo("A0024");
        assertThat(TicketAllocator.format("PD", 3, 7)).isEqualTo("PD007");
        assertThat(TicketAllocator.format("C", 4, 10000)).isEqualTo("C10000");
    }
}
