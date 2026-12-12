package my.gov.moh.hqs.core.analytics.web;

import my.gov.moh.hqs.core.analytics.SatisfactionReport;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;

/**
 * API-A13, report type {@code satisfaction} (SCR-17 "Patient satisfaction", REQ-10, REQ-32): face ratings per station and
 * per day with average, distribution 1..5 and response rate; {@code format=csv} downloads the same rows. ADMIN or MANAGEMENT.
 */
@RestController
@RequestMapping("/api/v1/admin/reports")
public class SatisfactionController {

    private static final MediaType CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final SatisfactionReport reports;
    private final Clock clock;

    public SatisfactionController(SatisfactionReport reports, Clock clock) {
        this.reports = reports;
        this.clock = clock;
    }

    /** Default range: the last 7 days including today. */
    @GetMapping("/satisfaction")
    public ResponseEntity<?> satisfaction(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                          @RequestParam(required = false, defaultValue = "json") String format, Actor actor) {
        LocalDate end = to != null ? to : LocalDate.now(clock);
        LocalDate start = from != null ? from : end.minusDays(6);
        SatisfactionReport.Report report = reports.report(start, end);
        return switch (format.toLowerCase()) {
            case "json" -> ResponseEntity.ok(report);
            // UTF-8 BOM so Excel opens BM names correctly
            case "csv" -> ResponseEntity.ok().contentType(CSV)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"laporan-kepuasan-" + start + "-" + end + ".csv\"")
                    .body("﻿" + reports.csv(report));
            default -> throw ApiException.validation("format must be json or csv");
        };
    }
}
