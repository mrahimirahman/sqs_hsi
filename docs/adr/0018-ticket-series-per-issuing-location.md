# ADR-0018: Configure ticket series per issuing location; a series selects the counters, a category selects the weight

- **Status:** Accepted
- **Date:** 2026-12-08
- **Deciders:** Rahimi; HSI registration practice (card "Pangkal No 1–3", [source](../source/hsi-registration-series-2026-12-08.md))
- **Tags:** data, operations
- **Amends:** [ADR-0011](0011-prefix-fixed-at-creation.md) (the fixed A/P/U prefix set), [ADR-0012](0012-ticket-sequence-facility-wide-per-day.md) (sequence key and scope). Answers OQ-05.

## Context and problem

The spec assumed three hard-coded prefixes: A standard, P priority and U urgent, all served by every counter with weighted ordering. HSI's main registration works differently today. There are three lettered series ("pangkal"), each with its own counters. Series A (counters 1–4) and B (counters 5–7) are chosen by the patient's department. Series C (counters 8–10) is for verified priority groups: senior citizens, OKU, pensioners and blood donors. Dental does not take a number at this location at all. The project lead's requirement is that "each queue number can be customised based on location".

## Decision

We will make numbering data, not code:

1. An **issuing location** is a place that issues numbers, such as the main registration hall or the dental registration. A location may use the facility's one-number-all-day rule or keep its own numbering.
2. A **ticket series** belongs to one issuing location and has a letter that is unique in the facility, a name, a digit count, an ordering mode (FIFO or WEIGHTED) and the service points that serve it.
3. **Series rules** pick the series when a number is issued, in rank order, first match wins: CATEGORY, then DEPARTMENT, then DEFAULT. A REDIRECT rule sends the patient elsewhere with a message and issues no number.
4. A **service point serves only its series** when it has any assigned. Counter 6 calls only B tickets.
5. The **priority category** stays separate from the series. It decides the weight used in clinics and pharmacy (spec/02 §3), and whether it can be derived from HIS data or must be verified at the counter.
6. The series of a ticket never changes after issue. Urgency remains a flag (unchanged from ADR-0011).
7. The sequence key becomes `(facility, service_date, series)`. The visit keeps its first number all day, as ADR-0012 decided, except at a location configured with its own numbering.

The pilot seed is HSI's card as written. The skeleton's A/P set is the same mechanism with one location and two series served by every counter.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Configurable series per location, separate from category | Matches HSI practice exactly; other hospitals and locations configure their own; priority by counter capacity or by weight, per series | More configuration and one more admin screen |
| B Keep A/P/U and map HSI's letters onto them | No model change | Cannot express department-based series or dedicated counters; "P" collides with *pesara* |
| C Hard-code HSI's three series | Fast | Breaks the "customise by location" requirement; every change needs a release |

## Consequences

- Positive: the registration hall works as staff know it, while the patient still keeps one number all day (REQ-01).
- Positive: the kiosk picks the series from the HIS appointment and the priority data, so patients no longer need to read the card to choose.
- Negative or accepted risk: department names on the card must be mapped to HIS clinic codes during discovery (OQ-21), and walk-ins need a rule (OQ-18).
- Follow-up: schema change (`issuing_location`, `ticket_series`, `ticket_series_rule`, service-point series, sequence key), admin screen for series, kiosk redirect message, TV grouping by series; backlog E3.10 and E3.11.

## References

- spec/02-queue-algorithm.md §8; spec/01-domain-model.md §2; spec/10-edge-cases.md OQ-05, OQ-18..OQ-21, EC-23..EC-25.
