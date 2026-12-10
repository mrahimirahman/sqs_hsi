# ADR-0010: Keep the master queue table in the QMS; the HIS holds only the Visit ID and timestamps

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi; hospital decision of 4–5 Dec 2026
- **Tags:** data, integration

## Context and problem

Two systems could own queue numbers: the HIS (adding tables and logic to a vendor system on JDK 8) or the QMS. The hospital wants staff to stay in the HIS, but the HIS vendor's capacity and willingness to change their schema are unknown, and the QMS must work even if the HIS cannot be changed.

## Decision

We will keep the master queue-number table and all queue state in the QMS database (PostgreSQL). The HIS receives the Visit ID and key timestamps through HL7 SIU^S14 (or the alternative agreed in the ICD, OQ-02) and stores them as references; the QMS never writes to HIS tables (INV-8). Staff screens inside the HIS display queue data fetched from the QMS API.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) QMS owns queue data | No HIS schema change; QMS works through HIS outages; clean rollback to iQMS | HIS reports need the SIU^S14 feed to see queue data |
| B HIS owns queue numbers | One database for staff reports | Vendor change on a legacy stack; QMS blocked by vendor timelines |
| C Shared table | Both read and write | Tight coupling; locking across systems; no anti-corruption layer |

## Consequences

- Positive: the QMS is deployable before any HIS change; iQMS rollback does not touch HIS data.
- Negative or accepted risk: the HIS's view of the queue lags by the SIU^S14 delivery (seconds).
- Follow-up: ICD item 7 (outbound acceptance).

## References

- Solution index "Data giliran"; spec/05-his-integration.md §3.
