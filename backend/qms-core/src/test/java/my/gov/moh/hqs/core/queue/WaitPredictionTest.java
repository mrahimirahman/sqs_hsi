package my.gov.moh.hqs.core.queue;

import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/** Blending of the live estimate with the historical profile (docs/spec/02 §7.1). */
class WaitPredictionTest {

    private static final int MIN = 5; // PREDICTION_MIN_SAMPLES

    private static WaitPrediction.Bucket bucket(int hour, int samples, int days, double med, double p80) {
        return new WaitPrediction.Bucket(1, hour, samples, days, med, p80, samples, 20.0, 30.0, 6.0, 2.0);
    }

    @Test
    void withoutHistoryTheLiveEstimateStaysAsBefore() {
        // 6 ahead × 10 min ÷ 2 points = 30 min; range up to ×1.3 = 39 → 40
        WaitPrediction.Result r = WaitPrediction.predict(6, 2, 10, 3, null, MIN);
        assertThat(r.estimateMin()).isEqualTo(30);
        assertThat(r.low()).isEqualTo(30);
        assertThat(r.high()).isEqualTo(40);
        assertThat(r.source()).isEqualTo("live");
        assertThat(r.liveWeight()).isEqualTo(1.0);
        assertThat(r.confidence()).isEqualTo("low"); // no history and only 3 served today
        assertThat(WaitPrediction.predict(6, 2, 10, 5, null, MIN).confidence()).isEqualTo("medium");
    }

    @Test
    void nothingServedTodayUsesHistoryAlone() {
        WaitPrediction.History h = new WaitPrediction.History(40, 6, 4, 6);
        WaitPrediction.Result r = WaitPrediction.predict(5, 1, 10, 0, h, MIN);
        // 5 × 4 = 20 (median) .. 5 × 6 = 30 (P80); the live 10 min has no weight yet
        assertThat(r.source()).isEqualTo("history");
        assertThat(r.liveWeight()).isEqualTo(0.0);
        assertThat(r.estimateMin()).isEqualTo(20);
        assertThat(r.low()).isEqualTo(20);
        assertThat(r.high()).isEqualTo(30);
        assertThat(r.confidence()).isEqualTo("medium"); // rich history, no live sample yet
    }

    @Test
    void weightShiftsToLiveAsTodaysSampleGrows() {
        WaitPrediction.History h = new WaitPrediction.History(40, 6, 4, 6);
        WaitPrediction.Result half = WaitPrediction.predict(5, 1, 10, MIN, h, MIN);
        assertThat(half.source()).isEqualTo("blend");
        assertThat(half.liveWeight()).isEqualTo(0.5);
        assertThat(half.estimateMin()).isEqualTo(35); // 5 × (0.5 × 10 + 0.5 × 4) = 35
        assertThat(half.high()).isEqualTo(50);        // 5 × (0.5 × 13 + 0.5 × 6) = 47.5 → 50
        assertThat(half.confidence()).isEqualTo("high");

        double w20 = WaitPrediction.predict(5, 1, 10, 20, h, MIN).liveWeight();
        double w45 = WaitPrediction.predict(5, 1, 10, 45, h, MIN).liveWeight();
        assertThat(w20).isCloseTo(0.8, within(1e-9));
        assertThat(w45).isCloseTo(0.9, within(1e-9));
        assertThat(WaitPrediction.predict(5, 1, 10, 45, h, MIN).estimateMin()).isEqualTo(45); // 5 × 9.4 = 47 → 45
    }

    @Test
    void openPointsDivideAndZeroPointsCountAsOne() {
        WaitPrediction.History h = new WaitPrediction.History(40, 6, 4, 6);
        assertThat(WaitPrediction.predict(6, 3, 10, 0, h, MIN).estimateMin()).isEqualTo(10); // 6 × 4 ÷ 3 = 8 → 10
        assertThat(WaitPrediction.predict(6, 0, 10, 0, h, MIN).estimateMin()).isEqualTo(25); // 6 × 4 ÷ 1 = 24 → 25
    }

    @Test
    void nobodyAheadMeansNoWaitAndTheRangeIsNeverEmpty() {
        WaitPrediction.Result zero = WaitPrediction.predict(0, 2, 10, 10, null, MIN);
        assertThat(zero.low()).isZero();
        assertThat(zero.high()).isZero();
        // a small estimate still shows a 5-minute wide range
        WaitPrediction.Result small = WaitPrediction.predict(1, 2, 2, 10, new WaitPrediction.History(40, 6, 2, 2), MIN);
        assertThat(small.high()).isGreaterThan(small.low());
    }

    @Test
    void thinHistoryIsLowConfidence() {
        WaitPrediction.History thinDays = new WaitPrediction.History(40, 2, 4, 6);
        WaitPrediction.History thinSamples = new WaitPrediction.History(12, 6, 4, 6);
        assertThat(WaitPrediction.historyThin(thinDays, MIN)).isTrue();
        assertThat(WaitPrediction.historyThin(thinSamples, MIN)).isTrue();
        assertThat(WaitPrediction.predict(5, 1, 10, 0, thinDays, MIN).confidence()).isEqualTo("low");
        assertThat(WaitPrediction.predict(5, 1, 10, 8, thinDays, MIN).confidence()).isEqualTo("medium");
    }

    @Test
    void poolWeighsBucketsBySamplesAndSkipsEmptyOnes() {
        WaitPrediction.History h = WaitPrediction.pool(Arrays.asList(bucket(9, 30, 5, 4, 6), bucket(10, 10, 3, 8, 12), null,
                new WaitPrediction.Bucket(1, 11, 0, 0, null, null, 4, 15.0, 20.0, null, null)));
        assertThat(h.samples()).isEqualTo(40);
        assertThat(h.days()).isEqualTo(5);
        assertThat(h.serviceMedianMin()).isCloseTo(5.0, within(1e-9)); // (30 × 4 + 10 × 8) ÷ 40
        assertThat(h.serviceP80Min()).isCloseTo(7.5, within(1e-9));    // (30 × 6 + 10 × 12) ÷ 40
        assertThat(WaitPrediction.pool(List.of())).isNull();
    }

    @Test
    void hoursSpannedFollowsTheExpectedWaitUpToThreeHours() {
        assertThat(WaitPrediction.hoursSpanned(10, 20)).isZero();
        assertThat(WaitPrediction.hoursSpanned(50, 20)).isEqualTo(1);
        assertThat(WaitPrediction.hoursSpanned(0, 600)).isEqualTo(WaitPrediction.MAX_HOURS_AHEAD);
    }
}
