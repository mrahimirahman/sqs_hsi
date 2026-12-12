package my.gov.moh.hqs.core.queue.web;

import my.gov.moh.hqs.core.queue.WaitProfileService;
import my.gov.moh.hqs.core.shared.security.Actor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Historical wait profile (docs/spec/02 §7.1, V15): API-A25 reads the aggregates per station × day of week × hour
 * (ADMIN or MANAGEMENT); API-A26 rebuilds them now from the last PREDICTION_HISTORY_WEEKS weeks (ADMIN, audited).
 */
@RestController
@RequestMapping("/api/v1/admin/wait-profile")
public class WaitProfileController {

    private final WaitProfileService profiles;

    public WaitProfileController(WaitProfileService profiles) {
        this.profiles = profiles;
    }

    /** API-A25; {@code dow} is the ISO day of week, 1 = Monday .. 7 = Sunday. */
    @GetMapping
    public WaitProfileService.Profile profile(@RequestParam(value = "station", required = false) String station,
                                              @RequestParam(value = "dow", required = false) Integer dow, Actor actor) {
        return profiles.profile(station, dow);
    }

    /** API-A26. */
    @PostMapping("/rebuild")
    public WaitProfileService.Summary rebuild(Actor actor) {
        return profiles.rebuildNow(actor);
    }
}
