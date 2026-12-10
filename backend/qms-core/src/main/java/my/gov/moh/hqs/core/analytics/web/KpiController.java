package my.gov.moh.hqs.core.analytics.web;

import my.gov.moh.hqs.core.analytics.KpiService;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;

/** API-A10. */
@RestController
@RequestMapping("/api/v1/admin/kpi")
public class KpiController {

    private final KpiService kpi;
    private final Clock clock;

    public KpiController(KpiService kpi, Clock clock) {
        this.kpi = kpi;
        this.clock = clock;
    }

    @GetMapping("/summary")
    public KpiService.Summary summary(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
                                      @RequestParam(required = false) String department, Actor actor) {
        return kpi.summary(date == null ? LocalDate.now(clock) : date);
    }
}
