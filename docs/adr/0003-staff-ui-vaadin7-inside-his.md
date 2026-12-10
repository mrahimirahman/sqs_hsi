# ADR-0003: Build staff and admin screens inside the HIS in Vaadin 7; use a temporary web staff panel in the skeleton

- **Status:** Accepted (who builds the screens is OQ-01); amended by [ADR-0020](0020-admin-settings-in-qms-web.md) on 2026-12-10
- **Date:** 2026-12-06
- **Deciders:** Rahimi; hospital requirement "one system for staff"
- **Tags:** architecture, delivery

## Context and problem

Clinic staff must call the next patient from the HIS patient-record screen without switching systems (REQ-21). The HIS is Vaadin 7 on JDK 8 and its vendor controls its codebase. Four options were assessed: server-side Vaadin 7 screens calling the QMS API, an Angular Element embedded in Vaadin, an iframe, or a separate browser tab.

## Decision

> **Amended 10 Dec 2026.** The admin configuration screens SCR-19 and SCR-20 stay in the QMS `staff-web` app and are not rebuilt in Vaadin 7 ([ADR-0020](0020-admin-settings-in-qms-web.md)). Everything else below still holds.

We will build the staff and admin screens (SCR-11 to SCR-13, SCR-16 to SCR-20) as server-side Vaadin 7 views inside the HIS, following the HIS design, calling the QMS REST API through `qms-client` and receiving updates through Vaadin `@Push` (polling where Push is unavailable). No Angular code runs inside the HIS. For the walking skeleton, a temporary Angular `staff-web` app exposes the same flows against the same API so the backend can be proven before the Vaadin work and before OQ-01 is settled.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Vaadin 7 views + REST | Native look; one session; one system | Largest HIS-side code; depends on vendor access or approval |
| B Angular Element in Vaadin | Reuses patient-app components | Rejected by the hospital: no Angular inside the HIS; JS connector maintenance |
| C iframe (BrowserFrame) | Few lines of vendor code | Foreign look; session and resize issues; rejected |
| D Separate tab | No HIS changes | Breaks "one system"; rejected |

## Consequences

- Positive: staff see one application; the QMS API is the only integration surface for screens.
- Negative or accepted risk: the biggest HIS-side job and the top project risk (vendor cooperation); mitigated by the ICD, the offer to build with vendor review, and the staff-web stand-in.
- Follow-up: OQ-01 to be decided at approval; `his-vaadin/` holds a sample view using `qms-client`.

## References

- Architecture summary "Staff screens inside the HIS" option table; prototype canvases, staff and admin pages.
