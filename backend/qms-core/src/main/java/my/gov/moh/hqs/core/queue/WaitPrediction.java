package my.gov.moh.hqs.core.queue;

import java.util.List;

/**
 * Wait-time prediction (docs/spec/02 §7, §7.1): blends the live estimate (EWMA of today's service times) with the
 * station's historical profile for the current and next hours, and turns it into a range median..P80 with a source and
 * a confidence flag. Pure functions, no I/O.
 */
public final class WaitPrediction {

    /** Without history the range high end is the live estimate times this (the ±30 % of §7). */
    public static final double LIVE_P80_RATIO = 1.3;
    /** History counts as thin below this many days with service in the hours used. */
    public static final int HISTORY_MIN_DAYS = 3;
    /** ... or below PREDICTION_MIN_SAMPLES times this many served entries. */
    public static final int HISTORY_SAMPLE_FACTOR = 4;
    /** At most this many hours after the current one feed the history part. */
    public static final int MAX_HOURS_AHEAD = 3;

    private WaitPrediction() {
    }

    /** One station × day-of-week × hour aggregate (a row of station_wait_profile). */
    public record Bucket(int dow, int hour, int samples, int days, Double serviceMedianMin, Double serviceP80Min, int waitSamples,
                         Double waitMedianMin, Double waitP80Min, Double throughputPerHour, Double openPoints) {
    }

    /** Service time history pooled over the hours a wait spans. */
    public record History(int samples, int days, double serviceMedianMin, double serviceP80Min) {
    }

    /**
     * {@code source}: live (no usable history), history (nothing served today yet), blend (both). {@code confidence}: low,
     * medium, high. {@code estimateMin} is rounded to 5 minutes like the earlier single figure; low..high is the range.
     */
    public record Result(int estimateMin, int low, int high, String source, String confidence, double liveWeight) {
    }

    /**
     * Samples-weighted pool of the buckets with service data. The pooled median is the samples-weighted mean of the bucket
     * medians (an approximation; buckets of one station and weekday are similar in size). Null when none has data.
     */
    public static History pool(List<Bucket> buckets) {
        int n = 0;
        int days = 0;
        double med = 0;
        double p80 = 0;
        for (Bucket b : buckets) {
            if (b == null || b.samples() <= 0 || b.serviceMedianMin() == null) {
                continue;
            }
            n += b.samples();
            days = Math.max(days, b.days());
            med += b.samples() * b.serviceMedianMin();
            p80 += b.samples() * (b.serviceP80Min() == null ? b.serviceMedianMin() : Math.max(b.serviceP80Min(), b.serviceMedianMin()));
        }
        return n == 0 ? null : new History(n, days, med / n, p80 / n);
    }

    /** Weight of the live estimate: 0 with nothing served today, 1 without history; n / (n + PREDICTION_MIN_SAMPLES) otherwise. */
    public static double liveWeight(int todaySamples, History history, int minSamples) {
        if (history == null) {
            return 1.0;
        }
        int n = Math.max(0, todaySamples);
        return (double) n / (n + Math.max(1, minSamples));
    }

    public static boolean historyThin(History history, int minSamples) {
        return history == null || history.days() < HISTORY_MIN_DAYS || history.samples() < HISTORY_SAMPLE_FACTOR * Math.max(1, minSamples);
    }

    /**
     * @param ahead          eligible entries before the patient
     * @param activePoints   service points open and not on break (REQ-44) that can serve the patient
     * @param liveServiceMin EWMA service time (§7), already floored at the station default
     * @param todaySamples   entries served at the station today
     * @param history        pooled history for the hours the wait spans, or null
     * @param minSamples     PREDICTION_MIN_SAMPLES
     */
    public static Result predict(int ahead, long activePoints, double liveServiceMin, int todaySamples, History history, int minSamples) {
        double open = Math.max(1, activePoints);
        double w = liveWeight(todaySamples, history, minSamples);
        double mid = history == null ? liveServiceMin : w * liveServiceMin + (1 - w) * Math.max(0.5, history.serviceMedianMin());
        double high = history == null ? liveServiceMin * LIVE_P80_RATIO
                : w * liveServiceMin * LIVE_P80_RATIO + (1 - w) * Math.max(0.5, Math.max(history.serviceMedianMin(), history.serviceP80Min()));
        int a = Math.max(0, ahead);
        double est = a * mid / open;
        double estHigh = Math.max(est, a * high / open);
        int estimate = round5(est);
        int low = estimate;
        int hi = ceil5(estHigh);
        if (a > 0 && hi <= low) {
            hi = low + 5;
        }
        String source = history == null ? "live" : todaySamples <= 0 ? "history" : "blend";
        boolean thin = historyThin(history, minSamples);
        boolean liveOk = todaySamples >= minSamples;
        String confidence = !thin && liveOk ? "high" : (!thin || liveOk) ? "medium" : "low";
        return new Result(estimate, low, hi, source, confidence, w);
    }

    /** Hours after the current one that a wait of {@code minutes} reaches, from {@code minuteOfHour}; capped at MAX_HOURS_AHEAD. */
    public static int hoursSpanned(int minuteOfHour, double minutes) {
        return (int) Math.min(MAX_HOURS_AHEAD, Math.max(0, Math.floor((minuteOfHour + Math.max(0, minutes)) / 60.0)));
    }

    static int round5(double minutes) {
        return (int) (Math.round(minutes / 5.0) * 5);
    }

    static int ceil5(double minutes) {
        return (int) (Math.ceil(minutes / 5.0 - 1e-9) * 5);
    }
}
