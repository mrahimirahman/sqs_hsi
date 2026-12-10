package my.gov.moh.hqs.core.api;

import my.gov.moh.hqs.core.admin.NumberingService;
import my.gov.moh.hqs.core.admin.SeriesSelector;
import my.gov.moh.hqs.core.admin.Station;
import my.gov.moh.hqs.core.admin.StationService;
import my.gov.moh.hqs.core.shared.security.Actor;
import my.gov.moh.hqs.core.shared.web.ApiException;
import my.gov.moh.hqs.core.visit.VisitService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * API-A19: "which series would this patient get?" for the settings screen (REQ-38). Either a real patient by MRN (category
 * derived from HIS data, department from today's earliest appointment) or a hypothetical category and department.
 */
@RestController
@RequestMapping("/api/v1/admin/ticket-series")
public class SeriesPreviewController {

    private final NumberingService numbering;
    private final VisitService visits;
    private final StationService stations;

    public SeriesPreviewController(NumberingService numbering, VisitService visits, StationService stations) {
        this.numbering = numbering;
        this.visits = visits;
        this.stations = stations;
    }

    public record PreviewRequest(String locationCode, String mrn, String category, String department, List<String> declaredCategories) {
    }

    public record RuleRef(UUID id, String kind, int rank, String note) {
    }

    public record PreviewResponse(String locationCode, String category, VisitDtos.SeriesRef series, VisitDtos.RedirectRef redirect, RuleRef rule) {
    }

    @PostMapping("/preview")
    public PreviewResponse preview(@RequestBody PreviewRequest req, Actor actor) {
        Set<String> declared = req.declaredCategories() == null ? Set.of() : new LinkedHashSet<>(req.declaredCategories());
        String location = numbering.resolveLocation(req.locationCode());
        String category;
        SeriesSelector.Choice choice;
        if (req.mrn() != null && !req.mrn().isBlank()) {
            VisitService.Identified id = visits.identify(req.mrn().trim(), null, location, declared);
            category = id.category();
            choice = id.series();
        } else {
            category = req.category() == null || req.category().isBlank()
                    ? numbering.deriveCategory(null, null, Set.of(), declared)
                    : req.category().trim().toUpperCase(Locale.ROOT);
            choice = numbering.choose(location, category, departmentKeys(req.department()));
        }
        RuleRef rule = choice.rule() == null ? null
                : new RuleRef(choice.rule().getId(), choice.rule().getKind().name(), choice.rule().getRank(), choice.rule().getNote());
        return new PreviewResponse(location, category, KioskController.seriesRef(choice), KioskController.redirectRef(choice), rule);
    }

    /** A station id or HIS code expands to all keys of that station; anything else is matched as a department name. */
    private Set<String> departmentKeys(String department) {
        if (department == null || department.isBlank()) {
            return Set.of();
        }
        String d = department.trim();
        for (Station st : stations.stations()) {
            if (st.getId().equalsIgnoreCase(d) || d.equalsIgnoreCase(st.getHisCode())) {
                return st.matchKeys();
            }
        }
        if (d.length() > 128) {
            throw ApiException.validation("department is too long");
        }
        return Set.of(d.toUpperCase(Locale.ROOT));
    }
}
