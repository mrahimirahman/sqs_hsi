# HQS end-to-end run (Playwright)

Drives the walking-skeleton slice of `docs/plan/01-walking-skeleton.md` §6 through the real browser screens
(kiosk, patient tracker, TV, door, staff console, pharmacy console) against a running stack, with the HIS mock
standing in for the HIS. Each step records a screenshot and its checks; `build-report.mjs` turns them into a
Bahasa Melayu report page and a PDF.

## Run

```bash
# 1. stack up (any ports; the defaults below are the Compose defaults)
docker compose -f ../infra/docker-compose.yml --profile apps up -d --build --wait

# 2. fresh demo data: the test publishes the HIS mock scenario itself, but tickets start at 0001 only on an empty day
docker exec hqs-postgres psql -U qms -d qms -c "drop schema public cascade; create schema public;"
docker compose -f ../infra/docker-compose.yml --profile apps restart qms-core his-adapter
docker compose -f ../infra/docker-compose.yml --profile apps restart frontend   # nginx re-resolves the new qms-core address (else 502)

# 3. run + report
npm ci && npx playwright install chromium
QMS_FRONTEND_URL=http://localhost:4200 QMS_CORE_URL=http://localhost:8080 QMS_ADAPTER_URL=http://localhost:8081 npm run e2e
```

Outputs (git-ignored): `report/index.html`, `report/shots/*.png`, `report/laporan-ujian-walking-skeleton.pdf`,
`report/results.json`; Playwright's own HTML report and traces under `test-results/`. Kept copies of each run
live under `docs/test-reports/`.

## What it checks

Kiosk identify and check-in for three mock patients (masked names, ticket prefixes A and P, QR), the patient
tracker at phone width (waiting, called, pharmacy, done), the TV and door displays reacting through SSE and
falling back to polling, the staff dev login, the weighted call-next (priority patient first), recall limits are
covered by the backend tests, the pharmacy stages and counter call, the outbound `qms_visit_link` rows, the
notification log (no PII), the KPI summary and the provisioned Grafana dashboard.

Since 9 Dec 2026 it also covers configurable ticket series (REQ-38, ADR-0018): the ADMIN settings tabs, the preview, the
"registration counter first" rule switched on and back off, a series B and a series C check-in, counter 8 calling only
series C, the registration TV (tv-3) and the EC-23 category change. Appointments are booked 20 minutes from the run time,
so the 60-minute check-in window is open at any hour. Kept copy: docs/test-reports/2026-12-09-walking-skeleton-ticket-series/.
