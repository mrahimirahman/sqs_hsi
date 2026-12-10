# ADR-0017: Integrate with the HIS through an HIS-side outbox table and a visit-link table, because the project team owns the HIS source

- **Status:** Accepted (feasibility confirmed by the code survey of 6 Dec 2026; accepted by the project lead the same day)
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** integration, architecture

## Context and problem

The earlier design assumed a third-party HIS vendor and ranked integration options by how little HIS code they needed. On 6 Dec 2026 the project lead confirmed that the project team **is** the HIS vendor and holds the source (`C:\hsi\hiskkm`). A survey of that code found: MySQL; Vaadin 7.6.5 without push; Hibernate 5.1 with XML mappings but **most clinical writes done by hand-built JDBC** on the borrowed session connection; an existing **outbox pattern** of `*_mirth` staging tables written in the same transaction and polled by Mirth Connect; manual integer `qms_no` columns on encounters and orders; CAS 2.0 giving only the username; no HL7 inbound to the HIS; no JAX-RS endpoints.

## Decision

We will:

1. Add a QMS-owned table `his_qms_mirth` to the HIS schema, shaped like the existing `*_mirth` tables, and insert a row from each capture point (appointments, attendance, lab orders, prescriptions, charges, payments) **in the same transaction**, through one helper class placed next to `MirthTransactionDBremote`.
2. Have `his-adapter` poll that table, read the referenced rows through read-only views, publish the canonical events MSG-01..08, and mark rows relayed. A Mirth channel may replace the poller if operations prefer (OQ-17).
3. Add a QMS-owned table `qms_visit_link` that the adapter upserts with Visit ID, ticket and timestamps, which HIS screens read instead of the manual `qms_no`. No HL7 SIU^S14 is produced.
4. Keep the canonical event contract, the mock adapter and the CDC fallback unchanged, so `qms-core` is unaffected.
5. Ship the HIS-side module (helper, two tables, views, Vaadin screens) as part of a normal HIS release through the existing GitLab pipeline.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) HIS-side outbox table + visit-link table | Exact, transactional events; follows the HIS's own proven pattern; no HL7 tooling; no binlog permissions; testable in the HIS build | Each capture point is a HIS code change; needs HIS releases at HSI (OQ-15) |
| B Hibernate event listeners | No changes at call sites | **Not viable**: encounters, orders and billing bypass Hibernate |
| C Debezium CDC on MySQL | No HIS code change | Needs row binlog and a replication user; schema-coupled; harder to attribute a change to a business event; kept as fallback |
| D HL7 v2 through Mirth Connect to the adapter | Reuses the interface engine | Mirth version and licence unknown; HL7 adds parsing and loses HIS keys; still needs the same capture points |
| E HIS calls the QMS REST API at each change | No adapter inbound | Couples HIS transactions to QMS availability; harder retries |

## Consequences

- Positive: the top two project risks (vendor cooperation, no interface) are withdrawn; events are exact and carry HIS keys; discovery shortens.
- Negative or accepted risk: integration becomes HIS release work at HSI with a change window; capture points must be found in the live code variants ("Remote" duplicates); the QMS depends on the HIS database being reachable for the relay.
- Follow-up: spec/05 §3–4 hold the table and capture-point definitions; backlog E2.4–E2.6; OQ-15, OQ-16, OQ-17.

## References

- HIS code survey report (6 Dec 2026); spec/05-his-integration.md §2–4; architecture summary option table.
