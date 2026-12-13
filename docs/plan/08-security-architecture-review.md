# Plan 08 · Security and architecture review (13 December 2026)

Three independent reviews were run over the whole repository on 13 December 2026: application security, infrastructure and deployment security, and architecture and engineering practice. This page is the register of what they found, what was fixed on the same day, and what remains with an owner. It is the checklist to clear before UAT (week 15) and before production (week 19).

Status: **Fixed** (in the repository, covered by a test where one applies) · **Open** (needs work, owner and target below) · **Decision** (needs a choice by HSI or the project lead).

## 1. Critical

| # | Finding | Status | What was done / what remains |
|---|---|---|---|
| C1 | Without a profile qms-core started in `dev`, where `/auth/dev-login` issues an ADMIN token to anyone | Fixed | No default profile in qms-core or his-adapter; compose requires `QMS_PROFILE` / `HIS_ADAPTER_PROFILE` from `infra/.env`. `ProductionGuard` refuses to start outside dev/test if dev login is on |
| C2 | Development secrets (JWT, integration key, iPayment, device keys) used silently when a variable was missing | Fixed | Secrets have no default outside the dev profile; `ProductionGuard` stops start-up on a missing, short or `dev-…` value and lists every problem (unit test `ProductionGuardTest`) |
| C3 | A VAPID private key was committed (compose and worker config) | Fixed (rotate per environment) | Defaults removed; a new local pair lives only in the git-ignored `infra/.env`. The old pair is in git history and is **burned**: never deploy it. Push is off unless the deployment provides a pair |
| C4 | The kiosk production bundle contained the device key `dev-kiosk-1`, and seeded dev device keys exist in every database | Fixed | Production bundles carry no device key: IT provisions each device once with `?key=…` from the device registry (API-A06), the key is kept on the device and removed from the address bar. Outside dev/test, qms-core disables any device still holding a seeded dev key at start-up |

## 2. High

| # | Finding | Status | What was done / what remains |
|---|---|---|---|
| H1 | Any device key reached every device endpoint (a TV key could check patients in); `allowed_ip` not enforced | Fixed | Kiosk, TV and door endpoints require their own device kind; a device bound to an address answers only from it (`SecurityHardeningIT`) |
| H2 | Poster code + IC/MRN returned an existing visit's full tracker token | Fixed | Public lookup, phone self-check-in and check-in by location report an existing visit without a token; the patient uses their own link, slip QR or the counter |
| H3 | Lookup throttle reset on every success, wrong poster codes not counted, client address spoofable | Fixed | Failures age out only; a wrong poster code counts; the address is resolved by Tomcat from trusted proxies only; nginx adds a per-address rate limit on `/api/v1/public/`. Open: shared (Redis) counters when more than one qms-core instance runs |
| H4 | A staff token with no stations meant "all stations"; any staff token could set `X-Acting-User` | Fixed | Empty station list grants nothing (ADMIN aside; MANAGEMENT may view); `X-Acting-User` only from the HIS service account or naming oneself; station queue read requires the station |
| H5 | Patient-data encryption key, poster codes and family links derived from the JWT secret | Fixed | Separate `QMS_FIELD_KEY` and `QMS_DERIVATION_KEY`, required outside dev. Open (M): key id in the ciphertext for rotation |
| H6 | Every infrastructure port published on all interfaces with default passwords | Fixed | Ports bind to `127.0.0.1` (`BIND_ADDR`); Postgres, RabbitMQ and Grafana passwords required from `infra/.env`. Open: Redis password and TLS for UAT |
| H7 | No TLS, no security headers | Fixed (headers) / Decision (TLS) | nginx sends CSP, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy`, HSTS, `server_tokens off`, 1 MB body limit. TLS termination point to confirm with HSI IT (MyGovCloud load balancer or nginx 443) |
| H8 | Push subscription endpoint could be any https URL (server-side request forgery from the worker) | Fixed | Endpoints must be at the browsers' push services (`hqs.security.push-endpoint-hosts`) |
| H9 | Two call-next on one room could call two patients | Fixed | The room row is locked before the busy check |
| H10 | Payments: no timeouts on HIS/iPayment, no row lock (double settle), amount not checked | Fixed | 3 s connect / 10 s read timeouts; the intent row is locked when settling; a PAID status with a different amount or currency is refused and audited. Open (M): move the outbound calls out of the database transaction |
| H11 | When RabbitMQ was down the displays froze; relay ran on request threads under one lock | Fixed | SSE fan-out is independent of the broker and runs from the database on every instance; the relay runs on its own thread; rows are claimed with `SKIP LOCKED` |
| H12 | Poison HIS messages re-queued forever | Fixed | Listener retry with back-off, then the dead-letter queue (`default-requeue-rejected: false`) |
| H13 | CI security gates exist only on paper (Trivy non-blocking, no image scan, no secret scan) | Fixed (13 Dec) | GitLab: blocking gitleaks (full history), Trivy fs (vuln, secret, misconfig) and Trivy image before `package:images`, versions pinned, accepted findings only in `.trivyignore`. GitHub: the same three gates in `.github/workflows/security.yml` on every push, pull request and weekly. First scans: gitleaks clean over all commits; Trivy found Bouncy Castle 1.78.1 (2 critical, 2 high), raised to 1.85 and re-scanned clean. Open: SonarQube stage once the GitLab server exists |

## 3. Medium and low (selected)

| # | Finding | Status |
|---|---|---|
| M1 | Scheduled jobs unsafe with two instances | Fixed for no-show, reminders, hold, fasting, wait profile, retention (advisory locks); end-of-day, capacity and payment sweeps are idempotent or row-locked |
| M2 | Missing indexes for per-call lookups; outbox and idempotency tables never purged | Fixed (V18 indexes, nightly retention: outbox 7 days, idempotency keys 2 days) |
| M3 | Concurrent-update and constraint errors returned 500 | Fixed (409 `CONCURRENT_UPDATE`) |
| M4 | `X-Request-Id` echoed unvalidated (log forging); no correlation id in logs | Fixed (validated; put in the log context as `request_id`). Open: propagate into outbox and message headers, JSON logs, OpenTelemetry |
| M5 | Device last-seen written on every request | Fixed (at most once a minute) |
| M6 | Redis health marked the service DOWN although Redis is only a projection | Fixed (health indicator off). Open: Redis is not used yet; remove or implement as ADR-0006 describes |
| M7 | Payment views minted a new tracker token on every kiosk poll | Fixed (derived token per intent, stored once) |
| M8 | Notification worker: no timeouts, no dedupe | Fixed (timeouts on calls to qms-core). Open (M): dedupe on the envelope id |
| M9 | Bean Validation used in only a few request records | Open (M) |
| M10 | Module boundaries pass only because nothing is internal | Open (L): move repositories into `internal` packages behind query services |
| M11 | No backups (WAL archiving, nightly base backup, restore drill) | Fixed (13 Dec) / Decision | Continuous WAL archiving, nightly base backup and logical dump, 30-day retention, restore drill script; first drill passed (PITR and dump match the live database). See [plan/09](09-backup-restore-runbook.md). Decision with HSI IT: where the backup volume lives in UAT/production and the off-site copy |
| M12 | Container hardening (read-only root, capability drop, resource limits, digests, non-root nginx) | Partly fixed (`no-new-privileges`, restart policy). Open (S) |
| M13 | Tests missing for ordering policy, payment races, concurrency | Open (M) |
| L1 | Geofence refusal returns the exact distance | Open (S): round to 10 m |
| L2 | JWT without audience check or revocation | Open: CAS integration (API-S19) |
| L3 | Push subscription stores the tracker URL with the raw token | Open (S): store the token id, rebuild the link when sending |

## 4. How to run each environment

- **Secrets file:** `infra/.env` is git-ignored and never on GitHub; only `infra/.env.example` is committed. Every machine, person and Claude session creates its own copy before running the stack (checklist in the [README](../../README.md#before-you-run-anything-local-secrets-checklist)). Its values are never pasted into chat, tickets or documents.
- **Local development:** copy `infra/.env.example` to `infra/.env`, keep `QMS_PROFILE=dev`; the dev profile supplies development secrets.
- **UAT and production:** `QMS_PROFILE` without `dev`; every secret in `.env.example` from the secret store; only the frontend published, behind TLS; provision kiosks, TVs and doors through the device registry (API-A06) and open each once with `?key=…`. qms-core lists every remaining problem and refuses to start until they are fixed.

## 5. Verification (13 December 2026)

- Backend: all qms-core integration and unit tests, his-adapter and notification-worker tests pass, including the new `SecurityHardeningIT` (device kinds, station scope, acting user, request id), `ProductionGuardTest` and `ClientIpTest`.
- Frontend: lint, unit tests and production builds of every app pass; production builds no longer inline a script (CSP `script-src 'self'`).
- Browser test on the hardened stack (no default profile, secrets from `infra/.env`, ports on 127.0.0.1, CSP and headers on): 98 steps, all passed. Checked on the running stack: CSP, `Referrer-Policy` and `X-Frame-Options` present; no device key in the kiosk bundle; Postgres published on 127.0.0.1 only. Report kept in docs/test-reports/2026-12-13-security-hardening/.
- Client address: qms-core reads it through Tomcat's RemoteIpValve (`server.forward-headers-strategy: native`), trusting X-Forwarded-For only from private-network proxies; nginx forwards the full host so same-origin checks work behind it.
