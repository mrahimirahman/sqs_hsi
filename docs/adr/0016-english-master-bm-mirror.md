# ADR-0016: Write the specification in English as master, with a Bahasa Melayu mirror after approval

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** delivery

## Context and problem

The client-facing documents (SRS, deck, whiteboard) are in Bahasa Melayu; the development team, libraries and vendor documentation work in English; both audiences must read the same facts. Maintaining two masters in parallel invites drift.

## Decision

We will write `docs/spec`, `docs/adr` and `docs/plan` in English as the single master. After the English set is reviewed and approved, a Bahasa Melayu mirror is produced under `docs/bm/` with the same file names and identifiers. When the English changes, the matching BM file is marked "Terjemahan belum dikemas kini" until re-translated. Identifiers (`REQ-`, `SCR-`, `API-`, constants) are never translated. Product strings follow their own i18n files, not these documents.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) English master, BM mirror | One source of truth; developers and vendor read the master; client reads BM | Translation lag |
| B BM master, English mirror | Matches the SRS language | Technical terms awkward; vendor and libraries are English |
| C Bilingual in one file | No lag | Twice the length; hard to review |

## Consequences

- Positive: reviews happen once, on the master; translation is a mechanical pass.
- Negative or accepted risk: the client may read a stale BM file; mitigated by the stale marker.
- Follow-up: produce `docs/bm/` after English sign-off (plan step 7).

## References

- docs/README.md "Updating the documents".
