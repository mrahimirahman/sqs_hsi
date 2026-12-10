# ADR-0012: Number tickets facility-wide per day so the patient keeps one number

- **Status:** Accepted; OQ-05 answered and sequence key amended by [ADR-0018](0018-ticket-series-per-issuing-location.md) on 2026-12-08
- **Date:** 2026-12-06
- **Deciders:** Rahimi; hospital requirement "one number for all appointments"
- **Tags:** data

## Context and problem

iQMS issues a new number at every station. The hospital's first objective is one number per patient per day. Yet each station has its own queue and displays must stay unambiguous.

## Decision

> **Amended 8 Dec 2026.** The sequence is kept per `(facility, service_date, series)`, and a location may keep its own numbering ([ADR-0018](0018-ticket-series-per-issuing-location.md)). The visit still keeps its first number all day.

We will allocate ticket numbers from a per-facility, per-day, per-prefix sequence (`TicketSequence`), and reuse the Visit's first number for every later entry of the same visit (`Facility.ticket_scope` = FACILITY). Uniqueness holds per visit per day per prefix; a station's display can therefore show the same number only once because a visit is in one queue at a time (pharmacy entries are not displayed until READY). A STATION scope remains available by configuration should a facility prefer per-station numbering (OQ-05).

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Facility-wide, reused per visit | One number all day; simplest for patients and announcements | Sequence contention at the facility level (one row lock; fine at pilot volumes) |
| B Per-station sequences | Familiar to iQMS users; independent | Several numbers per patient; contradicts REQ-01 |
| C Facility-wide, new number per station | Unique per entry | Patient holds several numbers; same drawback as B |

## Consequences

- Positive: REQ-01 is met literally; the Visit ID shown to patients is the ticket number.
- Negative or accepted risk: rollover past 9999 on very busy days (EC-06); five-digit displays handle it.
- Follow-up: confirm with clinic operations (OQ-05) in discovery.

## References

- spec/02-queue-algorithm.md §8.
