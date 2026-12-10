# Source documents (drop zone)

Three upstream documents were authored as Claude Docs and could not be read when this specification was written. Export them into this folder so the spec can be reconciled against the client-facing wording and numbering.

## What to export

| Document | Export as | Save as |
|---|---|---|
| **SRS & Spec Integrasi HIS** (FR-01..FR-33, NFR, HL7/FHIR, Call-next API, KPI, MG-01..MG-08) | Markdown preferred; `.docx` acceptable | `srs-spec-integrasi-his.md` (or `.docx`) |
| **Seni Bina Teknikal** (integration options, Vaadin 7 screens, services, stack, CAS 3.6, roadmap, risks) | Markdown preferred; `.docx` acceptable | `seni-bina-teknikal.md` (or `.docx`) |
| **Anggaran Man-day & Pelan Pilot** (sheet) | `.xlsx`, plus one `.csv` per tab | `anggaran-man-day.xlsx`, `anggaran-man-day.csv`, `pelan-pilot.csv` |

Keep the original language (Bahasa Melayu). Do not edit the exports; they are inputs, not working documents.

## Reconciliation checklist (run once the files are here)

1. **Requirements.** Map every provisional `REQ-nn` in `spec/00-overview.md` §5 to its `FR-nn`. Add the FR column in `spec/11-traceability.md`. Where the SRS has an FR with no REQ, add the requirement to the spec; where a REQ has no FR, raise it with the client or drop it.
2. **NFRs.** Replace the provisional `NFR-nn` list in `spec/09-nfr-operations.md` with the SRS numbering; keep our targets where the SRS is silent.
3. **Migration.** Confirm `MG-01..MG-08` wording in `spec/12-migration-iqms.md` matches SRS section 6.
4. **Integration.** Compare the HL7 message list and the Call-next API in the SRS with `spec/05-his-integration.md` and `spec/04-api.md`. Differences become `OQ-nn` entries until resolved.
5. **Timeline and estimate.** Load the sheet's phase breakdown into `plan/02-roadmap-24w.md` (man-days per phase) and check the 24-week plan against the roadmap page's "pilot live around week 26".
6. **Record.** Write one ADR ("Reconciliation with SRS vN") listing every change made, and tick this checklist with the date.

Until step 1 is done, `REQ-nn` identifiers are provisional and the traceability matrix's FR column is empty.

## Requirement records from HSI

- [HSI registration ticket series ("Pangkal"), 8 Dec 2026](hsi-registration-series-2026-12-08.md): transcription of the counter card; drives REQ-38 and ADR-0018.
