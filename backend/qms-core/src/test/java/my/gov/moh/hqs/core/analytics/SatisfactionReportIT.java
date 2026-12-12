package my.gov.moh.hqs.core.analytics;

import my.gov.moh.hqs.core.TestcontainersConfig;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Satisfaction report (API-A13 type satisfaction): face ratings per station and day, average, distribution 1..5 and
 * response rate (ratings ÷ completed visits served there), facility totals counting each visit once, and the CSV.
 * Seeded on fixed past days so other tests' data never falls in the range.
 */
@SpringBootTest
@Import(TestcontainersConfig.class)
@ActiveProfiles({"dev", "test"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SatisfactionReportIT {

    private static final LocalDate D1 = LocalDate.of(2025, 3, 3);
    private static final LocalDate D2 = LocalDate.of(2025, 3, 4);
    private static final LocalDate D3 = LocalDate.of(2025, 3, 5);

    @Autowired SatisfactionReport reports;
    @Autowired JdbcTemplate jdbc;

    @BeforeAll
    void seed() {
        AnalyticsTestData data = new AnalyticsTestData(jdbc);
        Instant t = Instant.now();
        // day 1: A orthopaedics + pharmacy (5), B orthopaedics (3), C orthopaedics (no rating), D medical (1), E abandoned (ignored)
        UUID a = data.visit(D1, "COMPLETED");
        data.entry(a, "CLN-ORT", "DONE", t);
        data.entry(a, "PHM-OP", "DONE", t);
        data.feedback(a, 5);
        UUID b = data.visit(D1, "COMPLETED");
        data.entry(b, "CLN-ORT", "DONE", t);
        data.feedback(b, 3);
        UUID c = data.visit(D1, "COMPLETED");
        data.entry(c, "CLN-ORT", "DONE", t);
        UUID d = data.visit(D1, "COMPLETED");
        data.entry(d, "CLN-MED", "DONE", t);
        data.feedback(d, 1);
        UUID e = data.visit(D1, "ABANDONED");
        data.entry(e, "CLN-ORT", "NO_SHOW", t);
        // day 2: F orthopaedics (4)
        UUID f = data.visit(D2, "COMPLETED");
        data.entry(f, "CLN-ORT", "DONE", t);
        data.feedback(f, 4);
    }

    @Test
    void aggregatesPerStationPerDayAndForTheFacility() {
        SatisfactionReport.Report r = reports.report(D1, D3);

        assertThat(r.totals().completedVisits()).isEqualTo(5);
        assertThat(r.totals().ratings()).isEqualTo(4);
        assertThat(r.totals().average()).isEqualTo(3.25);
        assertThat(r.totals().distribution()).containsExactly(1L, 0L, 1L, 1L, 1L);
        assertThat(r.totals().responseRate()).isEqualTo(0.8);

        assertThat(r.stations()).extracting(s -> s.station().id()).containsExactly("CLN-ORT", "CLN-MED", "PHM-OP"); // station sort order
        SatisfactionReport.Stat ort = r.stations().get(0);
        assertThat(ort.station().nameBm()).isEqualTo("Klinik Ortopedik");
        assertThat(ort.completedVisits()).isEqualTo(4);
        assertThat(ort.ratings()).isEqualTo(3);
        assertThat(ort.average()).isEqualTo(4.0);
        assertThat(ort.distribution()).containsExactly(0L, 0L, 1L, 1L, 1L);
        assertThat(ort.responseRate()).isEqualTo(0.75);
        assertThat(r.stations().get(1).average()).isEqualTo(1.0);
        assertThat(r.stations().get(2).average()).isEqualTo(5.0);

        assertThat(r.days()).extracting(SatisfactionReport.Stat::date).containsExactly(D1, D2, D3); // no gaps in the trend
        assertThat(r.days().get(0).completedVisits()).isEqualTo(4);
        assertThat(r.days().get(0).average()).isEqualTo(3.0);
        assertThat(r.days().get(1).average()).isEqualTo(4.0);
        assertThat(r.days().get(2).ratings()).isZero();
        assertThat(r.days().get(2).average()).isNull();
        assertThat(r.days().get(2).responseRate()).isNull();

        assertThat(r.rows()).extracting(s -> s.date() + " " + s.station().id())
                .containsExactly(D1 + " CLN-ORT", D1 + " CLN-MED", D1 + " PHM-OP", D2 + " CLN-ORT");
        SatisfactionReport.Stat ortDay1 = r.rows().get(0);
        assertThat(ortDay1.completedVisits()).isEqualTo(3);
        assertThat(ortDay1.ratings()).isEqualTo(2);
        assertThat(ortDay1.average()).isEqualTo(4.0);
        assertThat(ortDay1.responseRate()).isEqualTo(0.667);
    }

    @Test
    void rangeLimitsTheRows() {
        SatisfactionReport.Report r = reports.report(D2, D2);
        assertThat(r.totals().ratings()).isEqualTo(1);
        assertThat(r.rows()).singleElement().satisfies(s -> assertThat(s.station().id()).isEqualTo("CLN-ORT"));
        assertThat(r.days()).hasSize(1);
    }

    @Test
    void csvHasOneLinePerStationAndDayThenTheFacilityPerDay() {
        String csv = reports.csv(reports.report(D1, D3));
        List<String> lines = csv.lines().toList();
        assertThat(lines.get(0)).isEqualTo("date,station_id,station_name,ratings,average,score_1,score_2,score_3,score_4,score_5,completed_visits,response_rate");
        assertThat(lines).hasSize(1 + 4 + 3);
        assertThat(lines).contains("2025-03-03,CLN-ORT,Klinik Ortopedik,2,4.0,0,0,1,0,1,3,0.667");
        assertThat(lines).contains("2025-03-03,ALL,Semua,3,3.0,1,0,1,0,1,4,0.75");
        assertThat(lines).contains("2025-03-05,ALL,Semua,0,,0,0,0,0,0,0,");
        assertThat(SatisfactionReport.csvField("=SUM(A1)")).isEqualTo("'=SUM(A1)");
        assertThat(SatisfactionReport.csvField("O&G, clinic")).isEqualTo("\"O&G, clinic\"");
    }

    @Test
    void rejectsAnInvertedOrTooLongRange() {
        assertThatThrownBy(() -> reports.report(D3, D1)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> reports.report(D1, D1.plusDays(400))).isInstanceOf(ApiException.class);
    }
}
