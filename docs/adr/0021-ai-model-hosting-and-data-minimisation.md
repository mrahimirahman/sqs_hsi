# ADR-0021: Prediction models stay inside the QMS; language models only on MyGovCloud or a Malaysian-region provider; no patient identifiers reach any model

- **Status:** Proposed (decision requested from the HSI Head of IT, 11 December 2026)
- **Date:** 2026-12-11
- **Deciders:** Rahimi; HSI Head of IT (pending)
- **Tags:** architecture, security, pdpa, ai

## Context and problem

The AI roadmap (artifacts "Pelan Hala Tuju AI QMS HSI" / "AI Roadmap QMS HSI", 11 December 2026) proposes three items for the pilot (REQ-58 waiting-time prediction, REQ-59 no-show risk score, REQ-60 operations anomaly alerts) and several Phase 2 items that use language models (feedback text analysis, a grounded queue assistant in the patient app, neural voice announcements). The QMS holds patient identifiers (name, MRN, IC hash, phone) under PDPA and [ADR-0014](0014-pdpa-data-minimisation.md), and the hospital runs on MyGovCloud. Before any model is built we need one rule for where models run, what data they may see, and who decides.

## Decision

1. **Prediction models run inside the QMS.** Waiting-time, no-show, demand and anomaly models are trained and served from `qms-core/analytics` (batch jobs on the QMS database, model artefacts stored alongside KPI snapshots). No queue data leaves the QMS environment for training or inference.
2. **Language models only on approved hosting.** Any feature that calls a language or speech model (feedback text analysis, patient queue assistant, voice generation) uses a model hosted on MyGovCloud or by a provider with a Malaysian region and a PDPA-compliant contract approved by HSI. Public consumer APIs are not used. Voice clips are generated once, offline, and cached on the edge node; nothing is called in real time during operations.
3. **Data minimisation for every model.** Training and inference use queue fields only: times, station, service point, ticket series, priority category, age band, appointment lead time, reminder outcomes and device metrics. Name, MRN, IC, phone, free-text names and exact date of birth are never features and never appear in prompts. Free-text comments are stripped of numbers and capitalised names before analysis. The assistant sees only the current visit's journey, the station directory and the FAQ, never another patient's data.
4. **Human in the loop and explainability.** Models suggest; the approved queue rules ([02](../spec/02-queue-algorithm.md), [03](../spec/03-journey-rules.md)) decide. Every prediction shown to a patient or staff member carries a one-line reason, every accepted or rejected suggestion is written to the audit log, and every AI feature has its own off switch in Settings (per station where it applies).
5. **Bilingual and clinical guardrails.** Generated text is reviewed in BM and EN before release; the patient assistant answers queue and wayfinding questions only, declines clinical questions and refers the patient to the counter.

## Consequences

- REQ-58 and REQ-60 fit inside the current analytics and monitoring scope; REQ-59 is new work (≈6 man-days) absorbed by contingency or raised as a change request.
- Phase 2 language-model features cannot start until HSI decides the hosting provider and the project team has filed a PDPA/DPIA note; the roadmap lists this as decision 3.
- A model registry entry (version, training window, features, KPI) is kept in the analytics module and reported in the dashboard, so the Head of IT can see what each model was trained on.
- Rejected alternative: calling a public cloud model API from the patient app with masked data. Rejected because masking free text cannot be guaranteed and because hosting outside Malaysia needs an approval that the pilot timeline does not allow.

## Related

[ADR-0014](0014-pdpa-data-minimisation.md) data minimisation; [08-security-pdpa.md](../spec/08-security-pdpa.md); REQ-58..REQ-60 in [00-overview.md](../spec/00-overview.md); backlog epic E17 in [05-backlog.md](../plan/05-backlog.md).
