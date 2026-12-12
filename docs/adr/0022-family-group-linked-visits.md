# ADR-0022: A family group links separate visits; it is not a shared ticket

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Rahimi
- **Tags:** domain, queue, pdpa

## Context and problem

A parent brings two children to the same clinic (REQ-62). The HIS keeps one encounter, one bill and one appointment per patient, and the QMS keeps one visit per patient per day (INV-1, [ADR-0010](0010-master-queue-numbers-in-qms.md)). The guardian, however, is one person who cannot be in two rooms at once and wants one phone to follow both children. Three designs were considered: one family ticket covering both children; a staff-side grouping after check-in; and a link between the children's own visits.

## Decision

A **family group is a link between otherwise independent visits**. Each child keeps their own patient record, visit, ticket (same series when registered at the same location), HIS encounter, payment and tracker link. The group (`visit_group`, migration V17) carries no personal data: facility, date, channel and the member visits. It is created when the second member is registered with the first member's tracker token (`group_token`), from the kiosk slip screen or the tracker's poster flow, and holds at most `GROUP_MAX` = 4 visits.

The queue treats the group with three rules inside the ordinary ordering ([02 §13](../spec/02-queue-algorithm.md)): the members share the earliest member's anchor time; while one member is in a room the other rooms skip the siblings; the room that finished a member calls the next member first within 30 minutes unless an urgent entry heads the list. The tracker lists the members and switches between them on one phone through API-P20, which mints a token per member only for the registering patient's own token; a companion link never sees the group.

## Consequences

- No change to the HIS integration, to payment or to ticket numbering: the family is invisible to the HIS beyond two ordinary encounters.
- The ordering code gains a joined-at function and a post-filter per room; both are unit- and integration-tested (FamilyGroupIT).
- A priority patient can be delayed by one consultation when a family is in the room (bounded, documented as an edge case).
- Rejected: **one family ticket**, because the HIS, payment and the audit trail are per patient and a shared number would break INV-1 and the counter scan; **staff grouping after check-in**, because the guardian is at the kiosk, not at a counter, and the second child's number should come out linked at once (kept as a later story E19.8); **a shared tracker token for the family**, because tokens are per visit and revoking a companion link must stay per visit (EC-47).

## Related

REQ-62 in [00-overview.md](../spec/00-overview.md); [02 §13](../spec/02-queue-algorithm.md); [plan/07-family-group.md](../plan/07-family-group.md); [ADR-0008](0008-opaque-same-day-patient-tokens.md) tokens; [ADR-0014](0014-pdpa-data-minimisation.md).
