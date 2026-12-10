# ADR-0014: Apply PDPA as a contract baseline with data minimisation by design

- **Status:** Accepted (instruments to confirm, OQ-10)
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** security, data

## Context and problem

The Personal Data Protection Act 2010 exempts the Federal Government (s.3(1)), so it does not bind the hospital directly, yet patients, staff and auditors expect PDPA-level handling, and public-sector circulars (SPA 2/2021) and KKM policy apply. The QMS could receive far more HIS data than it needs.

## Decision

We will treat PDPA as a contractual baseline and design for minimisation: the adapter drops diagnoses, test and drug names and charge amounts before publishing events; IC numbers are hashed on arrival and never stored in clear; names and phones are encrypted and shown only to staff or to the patient's own tracker; public displays and public lookups carry numbers only; logs never contain identifiers; retention limits pseudonymise operational data after 90 days. Audit trails are kept per government record rules.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) PDPA baseline + minimisation | Defensible to patients and auditors; smaller breach impact; simpler consent story | Some analytics (by diagnosis) impossible; by design |
| B Store the full HIS feed for future analytics | Flexibility | Health data in a queue system; large PDPA and security scope |
| C Rely on the exemption | Least work | Reputational and policy risk; contradicts hospital expectations |

## Consequences

- Positive: a lost tracker link or display screenshot reveals no identity.
- Negative or accepted risk: staff screens still show names and MRNs (needed to serve patients); protected by CAS, roles and station scoping.
- Follow-up: confirm instruments and retention periods with HSI IT and legal (OQ-10).

## References

- spec/08-security-pdpa.md §5, §7, §8.
