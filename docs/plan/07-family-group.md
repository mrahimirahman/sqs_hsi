# Plan 07 · Family group (REQ-62)

*Status: built and tested on 11 December 2026 (backend, kiosk, patient app, staff console, browser test). This page records the plan it was built from, so the rollout and the open question can be followed.*

## 1. Why

A parent brings two children to the same clinic. Before this slice each child was handled correctly but independently: two kiosk runs from the welcome screen, two tracker links in two browser tabs, two tickets ordered on their own, and nothing stopped Room 3 from calling one child while Room 4 called the other. The question from the project owner on 11 December 2026 ("how do we cater for a mother with two appointments for two children?") exposed the gap.

## 2. Scope

**In:** register the next family member from the kiosk slip screen or from the tracker (poster-QR flow); one `visit_group` per family, at most 4; the three queue rules of [02 §13](../spec/02-queue-algorithm.md) (anchor, defer, follow); the family strip on the tracker with API-P20; family chips on the kiosk slip; a family icon on the staff grid; integration, unit and browser tests; EN and BM specification.

**Out (recorded as later stories E19.7, E19.8 and OQ-32):** guardian data on the group; combined notifications; merging existing visits; families across two issuing locations.

## 3. Design in one paragraph

Each child stays a full patient-visit with their own ticket, HIS encounter, payment and link, because the HIS and the billing are per patient ([ADR-0022](../adr/0022-family-group-linked-visits.md)). The group is a link table only. Ordering gives every member the earliest `joined_at` of the group (so they sit together), one room at a time holds the family (the other rooms skip the siblings), and the room that finished a member takes the next one within 30 minutes. Tokens for the siblings are minted only on an explicit call (API-P20) with the registering patient's own token, never through a companion link, and the snapshot (API-P03) carries tickets and statuses only.

## 4. Build steps and acceptance (all done 11 Dec 2026)

| # | Step | Acceptance |
|---|---|---|
| 1 | Migration V17 (`visit_group`, `visit.group_id`, `payment_intent.group_visit_id`) | Flyway clean start in the integration tests |
| 2 | `CheckInCommand.groupOfVisitId`; `VisitService.groupFor` (GROUP_MAX, 409 `GROUP_FULL` / `GROUP_CLOSED` / `GROUP_SAME_PATIENT`); `TokenService.groupAnchor` (companion → 403) | FamilyGroupIT "at most four members" |
| 3 | `group_token` on API-D02, API-D10, API-P15; `group` on API-D02/D10/P15 responses and API-P03 (patient role only); API-P20 | FamilyGroupIT "children registered together", OpenApiContractIT |
| 4 | Ordering: `OrderingPolicy` with a joined-at function; `QueueQueries.groupAnchors`, `applyGroupRules` (defer, follow); `EntryView.groupSize` | FamilyGroupIT: stranger between the children sorts after both; Room 2 skips the sibling; Room 1 calls the sibling before an elderly patient with a longer weighted wait |
| 5 | Kiosk: `KioskFlow.addFamilyMember`, `group_token` on both check-in paths, slip chips, "Daftar ahli keluarga seterusnya" | KioskFlow spec; e2e family-first-child, family-second-child |
| 6 | Patient app: `FamilySwitcherComponent` (API-P20 once, sessionStorage), SCR-10 family mode (`kumpulan`), poster memo | family-switcher spec; e2e family-tracker-switcher |
| 7 | Staff grid icon and tooltip | e2e family-room-follow (icon visible, follow confirmed) |
| 8 | Documentation EN + BM: REQ-62, 01, 02 §13, 04, 06 §14, 10 EC-55..EC-58 + OQ-32, 11, backlog E19, ADR-0022 | id grep in docs/README |

## 5. Rollout

No setting: the feature is always on; a kiosk or phone that never sends `group_token` behaves exactly as before. Staff briefing (one line in the call-panel guide): "a family icon means the next member follows into your room; finish the first child, press Call next". HSI decides OQ-32 by week 8.

## 6. Risks

- A group member with a much higher weight (an OKU child) can sort ahead of a standard sibling: the anchor keeps them close, the defer and follow rules keep them in one room. Watch in hypercare.
- The follow rule delays one priority patient by one consultation when a family is in the room. Bounded by the 30-minute window and overridden by urgent entries.
- API-P20 mints a token per member per call; the patient app caches them per session. A phone that clears storage simply fetches again.
