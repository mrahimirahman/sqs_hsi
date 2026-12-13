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

When other local services hold 4200, 8080 or 8081 (often only on the IPv6 loopback, so `localhost` reaches them while
`127.0.0.1` reaches Docker), start the stack on other host ports and point the run at `127.0.0.1`:

```bash
export FRONTEND_PORT=4700 QMS_CORE_PORT=8700 HIS_ADAPTER_PORT=8701 NOTIFICATION_PORT=8702 GRAFANA_PORT=3700 QMS_PUBLIC_BASE_URL=http://127.0.0.1:4700 MOCK_PUBLIC_BASE_URL=http://127.0.0.1:8701
docker compose -f ../infra/docker-compose.yml --profile apps up -d --wait
QMS_FRONTEND_URL=http://127.0.0.1:4700 QMS_CORE_URL=http://127.0.0.1:8700 QMS_ADAPTER_URL=http://127.0.0.1:8701 QMS_GRAFANA_URL=http://127.0.0.1:3700 npm run e2e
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
so the 60-minute check-in window is open at any hour.

Every browser context is created with `serviceWorkers: 'block'`: the apps register an Angular service worker in
production builds and requests made by a worker bypass Playwright route interception (the TV polling-fallback step blocks
the stream with a route). The PWA behaviour itself is covered by the Nx unit tests, not here.

Since 10 Dec 2026 it also covers the clinic counter arrival (REQ-43, SCR-21): Nur scans her slip QR at the clinic
counter scanner (the test types the tracker URL and presses Enter, as a wedge scanner does), the second scan keeps the
first time, and the call panel shows "Tiba hh:mm" against "Belum tiba".

The same run covers self-check-in with payment (docs/spec/13, mock HIS service and mock iPayment in his-adapter): the
settings switch for REG-MAIN, an exempt patient (number at once), a paying patient (kiosk QR → mock iPayment page on the phone
→ signed callback → HIS receipt → number on the kiosk, tracker on the phone) and a non-citizen sent to the counter.
Web Push and the device registry (11 Dec 2026): after Nur opens her tracker the test registers a push subscription for
her visit through API-P07 (headless Chromium cannot grant push permission, so the endpoint is a fake https host); when
Room 3 calls her, the notification-worker reads the subscription through the integration key, tries the push and reports
the outcome, which the test reads from GET /admin/notifications (FAILED against the fake endpoint, SENT against a real
browser). The kiosk, TV and door pages heartbeat every minute, so GET /admin/devices shows them online; the test also
creates a device and uses its one-time key (steps push-subscribe, push-delivery-log, devices-online).

The phone-only path follows (docs/spec/13 phone path, SCR-10): the REG-MAIN poster QR from API-A21, Rajeswari opens
`/daftar` on her phone, looks herself up by IC, presses "Daftar masuk & bayar", pays on the mock iPayment page on the
same phone and lands on the tracker with a series-C number (steps poster-qr … phone-paid-tracker).
`MOCK_PUBLIC_BASE_URL` is where the phone reaches the mock iPayment page; `QMS_PUBLIC_BASE_URL` is where the page sends it back. Kept copies: docs/test-reports/2026-12-11-week1-pwa-staffops/ (70 steps, latest: PWA frontend, service workers blocked, backend with migration V7), 2026-12-11-phone-self-payment/, 2026-12-10-self-payment/, 2026-12-10-clinic-arrival/, 2026-12-09-walking-skeleton-ticket-series/.

## Security settings (13 Dec 2026)

- The stack needs `infra/.env` (copy `infra/.env.example`; `QMS_PROFILE=dev`, `HIS_ADAPTER_PROFILE=mock`, random values for every secret). Compose refuses to start without it.
- Production bundles carry no device keys. The test provisions the kiosk once with `/kiosk/?key=dev-kiosk-1` (stored on the device and removed from the address bar); TV and door pages pass `?key=` the same way.
- The Grafana admin password comes from `GRAFANA_PASSWORD` in `infra/.env`; pass it to the test as `QMS_GRAFANA_PASSWORD`.
- Kept run: docs/test-reports/2026-12-13-security-hardening/ (98 steps, all passed, on the hardened stack).
