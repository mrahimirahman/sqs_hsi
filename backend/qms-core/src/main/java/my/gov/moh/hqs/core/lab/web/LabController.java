package my.gov.moh.hqs.core.lab.web;

import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.lab.LabService;
import my.gov.moh.hqs.core.lab.LabViews;
import my.gov.moh.hqs.core.queue.QueueQueries;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** API-S27 lab board and API-S28 "sample taken" (V16). Calling, recall, skip and no-show use the station queue's API-S03..S06. */
@RestController
@RequestMapping("/api/v1/staff/lab")
public class LabController {

    private final LabService lab;
    private final QueueQueries queries;
    private final StationService stations;
    private final Clock clock;

    public LabController(LabService lab, QueueQueries queries, StationService stations, Clock clock) {
        this.lab = lab;
        this.queries = queries;
        this.stations = stations;
        this.clock = clock;
    }

    @GetMapping("/stations/{stationId}/board")
    public LabViews.LabBoard board(@PathVariable String stationId, Actor actor,
                                   @RequestHeader(value = "Accept-Language", required = false) String language) {
        return lab.board(stationId, language != null && language.toLowerCase().startsWith("en") ? "en" : "ms");
    }

    @PostMapping("/entries/{entryId}/collected")
    public Map<String, Object> collected(@PathVariable UUID entryId, Actor actor) {
        LabService.Collected c = lab.collected(entryId, actor);
        Map<String, Object> body = new HashMap<>();
        body.put("entry", queries.view(c.entry(), stations.station(c.entry().getStationId()), false, null, c.entry().isUrgentCategory(), "ms", Instant.now(clock)));
        body.put("lab", c.lab());
        queries.journeyView(c.entry().getVisitId(), "ms").stream().filter(s -> "ACTIVE".equals(s.status())).findFirst()
                .ifPresent(next -> body.put("next_step", next));
        return body;
    }
}
