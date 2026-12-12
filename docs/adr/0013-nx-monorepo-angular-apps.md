# ADR-0013: Build all patient-facing apps as Angular applications in one Nx workspace

- **Status:** Accepted; context note amended on 2026-12-11 (languages)
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** architecture, delivery

## Context and problem

The kiosk, the patient PWA, the TV display, the door display and the temporary staff panel share an API client, SSE handling, translations (four languages at the time; Bahasa Melayu and English only since 11 Dec 2026, REQ-14), and visual components, but have different form factors and deployment targets.

## Decision

We will keep them in one Nx workspace (`frontend/`) as separate Angular 22 applications (`kiosk`, `patient`, `tv-display`, `door-display`, `staff-web`) with shared libraries (`libs/api` generated from the OpenAPI contract, `libs/sse`, `libs/ui`, `libs/i18n`). The patient app uses `@angular/pwa` for installability and Web Push. The workspace builds affected apps only in CI.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Nx monorepo, Angular | Shared code with enforced boundaries; one toolchain; affected-only builds | Nx learning curve |
| B Separate repositories per app | Independent release | Duplicated client and i18n code; drift |
| C One Angular app with routes for every device | Minimal setup | Kiosk and TV bundles carry PWA code; deployment coupling |

## Consequences

- Positive: a change to the API contract regenerates one client used by all apps (T-01, T-09).
- Negative or accepted risk: `staff-web` operation views are temporary and are frozen once the Vaadin screens exist ([ADR-0003](0003-staff-ui-vaadin7-inside-his.md)); its settings views are permanent ([ADR-0020](0020-admin-settings-in-qms-web.md)).
- Follow-up: none.

## References

- Angular 22 release; Nx documentation.
