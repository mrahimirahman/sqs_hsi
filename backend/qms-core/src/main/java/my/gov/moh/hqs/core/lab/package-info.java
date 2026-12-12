/**
 * Lab module (Phase 2 "Lab", V16): the blood-lab console on top of the station queue at LAB-01. The lab board
 * (API-S27) with waiting, called, collected and result-ready columns; "sample taken" (API-S28) completing the lab entry
 * and recording the collection; fasting patients weighted like a priority category before {@code FASTING_PRIORITY_UNTIL};
 * the lab status the patient tracker shows. HIS lab orders (MSG-04) and results (MSG-09) arrive through the visit module;
 * the journey engine places the LAB step and holds the clinic for the result. Depends on visit, queue and admin; nothing
 * but the API module depends on it.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Lab")
package my.gov.moh.hqs.core.lab;
