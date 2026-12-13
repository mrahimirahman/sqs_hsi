# HQS: Queue Management System for Hospital Sultan Ismail

A new hospital Queue Management System (QMS) that gives each patient **one queue number for all appointments on the same day**, lets staff **call patients from inside the HIS**, and replaces the existing iQMS **clinic by clinic** at Hospital Sultan Ismail (HSI), Johor.

**Status: specification and planning.** This repository holds the developer specification, architecture decisions and delivery plan. No application code exists yet. The first build increment is a *walking skeleton* described in [docs/plan/01-walking-skeleton.md](docs/plan/01-walking-skeleton.md).

## Start here

| If you are... | Read |
|---|---|
| New to the project | [docs/spec/00-overview.md](docs/spec/00-overview.md) |
| Building the backend | [01-domain-model](docs/spec/01-domain-model.md), [02-queue-algorithm](docs/spec/02-queue-algorithm.md), [03-journey-rules](docs/spec/03-journey-rules.md), [04-api](docs/spec/04-api.md) |
| Building the HIS integration | [05-his-integration](docs/spec/05-his-integration.md) |
| Building self-check-in with payment (iPayment) | [13-self-payment](docs/spec/13-self-payment.md), [ADR-0019](docs/adr/0019-auto-encounter-and-ipayment-at-check-in.md) |
| Building screens (Angular or Vaadin 7) | [06-screens](docs/spec/06-screens.md), [04-api](docs/spec/04-api.md) |
| Planning or managing delivery | [plan/02-roadmap-24w](docs/plan/02-roadmap-24w.md), [plan/05-backlog](docs/plan/05-backlog.md) |
| Deciding the optional hardware (door displays, clinic QR scanners) | [plan/06-hardware-options](docs/plan/06-hardware-options.md) |
| Reskinning the screens (Google Stitch prompts, design tokens) | [design/stitch-prompts](docs/design/stitch-prompts.md), `frontend/libs/ui/src/lib/styles/tokens.scss` |
| Wondering why something was decided | [docs/adr/](docs/adr/) |

Document conventions, identifier scheme and verification commands: [docs/README.md](docs/README.md).

## Repository layout

```
hqs/
  docs/           specification, ADRs, plan, Bahasa Melayu mirror
  backend/        Maven multi-module: qms-api, qms-core, his-adapter, notification-worker, qms-client (Java 8)
  frontend/       Nx workspace: patient (PWA), kiosk, tv-display, door-display, staff-web (temporary); libs api, sse, ui, i18n
  his-vaadin/     Sample Vaadin 7 call panel and integration notes for the HIS build
  infra/          docker-compose for local dev and the pilot; Prometheus and Grafana provisioning
  scripts/        demo.py: the walking-skeleton demo over HTTP
  e2e/            Playwright browser run of the slice with a BM screenshot report and PDF (kept runs in docs/test-reports/)
```

## Before you run anything: local secrets checklist

The stack reads its secrets and profiles from `infra/.env`. That file is **git-ignored and never on GitHub**; only the template `infra/.env.example` is. Each machine (and each person or Claude session working on this repository) makes its own.

- [ ] Copy the template: `cp infra/.env.example infra/.env`
- [ ] Keep `QMS_PROFILE=dev`, `HIS_ADAPTER_PROFILE=mock`, `NOTIFICATION_PROFILE=log` for local runs
- [ ] Fill `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD`, `GRAFANA_PASSWORD` (on an existing local database keep the password it was created with, `qms`)
- [ ] Give every secret a random value (`QMS_JWT_SECRET`, `QMS_DERIVATION_KEY`, `QMS_FIELD_KEY`, `QMS_INTEGRATION_KEY`, `IPAYMENT_SECRET`), e.g. `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`
- [ ] For Web Push, generate a VAPID pair for this machine and set `QMS_PUSH_ENABLED=true`, `QMS_VAPID_PUBLIC_KEY`, `QMS_VAPID_PRIVATE_KEY` (or leave push off)
- [ ] Never commit `infra/.env`, never paste its values into chat, tickets or documents
- [ ] Never use the VAPID pair that was in git before 13 Dec 2026: it is compromised
- [ ] Kiosk, TV and door pages: open each once with `?key=<device key>` (local: `dev-kiosk-1`, `dev-tv-1`, `dev-door-1`); the key is stored on the device

Without `infra/.env`, `docker compose` stops with "set … in infra/.env". UAT and production use the same file names with values from the secret store and `QMS_PROFILE` without `dev`; qms-core refuses to start with development secrets there (see [docs/plan/08-security-architecture-review.md](docs/plan/08-security-architecture-review.md) §4).

## Quick start (walking skeleton)

Requires Docker, Java 21+, Maven 3.9, Node 24.

```bash
docker compose -f infra/docker-compose.yml up -d           # PostgreSQL, Redis, RabbitMQ, Prometheus, Grafana
cd backend && mvn -q -DskipTests package
mvn -pl qms-core spring-boot:run -Dspring-boot.run.profiles=dev             # :8080 (migrates and seeds HSI); no profile = production rules
mvn -pl his-adapter spring-boot:run -Dspring-boot.run.profiles=mock          # :8081 (HIS tiruan)
mvn -pl notification-worker spring-boot:run -Dspring-boot.run.profiles=log   # :8082
python ../scripts/demo.py                                 # check-in, weighted call, pharmacy, KPI
cd ../frontend && npm ci && npx nx serve kiosk            # :4201; patient :4200, tv :4202, door :4203, staff :4204
```

Grafana: http://localhost:3000 (user admin, password `GRAFANA_PASSWORD` from `infra/.env`), dashboard "QMS · Queue health". RabbitMQ: http://localhost:15672 (user qms, password `RABBITMQ_PASSWORD`). All published ports listen on 127.0.0.1 only. Tests: `cd backend && mvn verify` (Testcontainers) and `cd frontend && npx nx run-many -t lint,test,build`.

If ports 8080–8082 are taken, start the services with `--server.port=…` and set `QMS_CORE_URL` / `QMS_ADAPTER_URL` for the demo script (see [backend/README.md](backend/README.md)); the frontend dev servers read `QMS_API_TARGET` for their `/api` proxy.

## Architecture in one paragraph

Patient-facing screens (kiosk, PWA tracker, TV and room-door displays) are Angular + PWA apps. The backend `qms-core` is a Spring Boot 4 modular monolith on MyGovCloud, with two separate deployables from day one: `his-adapter` (HL7 v2 in, SIU^S14 out, CDC fallback) and `notification-worker` (Web Push first, SMS fallback). Staff and admin screens are built **inside the HIS in Vaadin 7**, following the HIS design, and call the QMS REST API through a Java 8 `qms-client`. The master queue table lives in the QMS database; the HIS keeps only the Visit ID and key timestamps. See [docs/spec/00-overview.md](docs/spec/00-overview.md) and [ADR-0001](docs/adr/0001-modular-monolith-two-deployables.md).

## Source material

The specification is derived from the design artifacts produced in December 2026 (solution index, architecture summaries, whiteboard, 20-screen prototype canvases, proposal deck) and must be reconciled with the SRS, the technical architecture document and the man-day sheet once they are exported into [docs/source/](docs/source/README.md). Until then functional requirements carry provisional `REQ-xx` identifiers.

## Language

English is the master language for all documents under `docs/spec`, `docs/adr` and `docs/plan`. A Bahasa Melayu mirror of the spec and plan lives under [docs/bm/](docs/bm/README.md), produced after the English set was approved on 6 Dec 2026 ([ADR-0016](docs/adr/0016-english-master-bm-mirror.md)). User-facing strings in the product are Bahasa Melayu and English (Mandarin and Tamil removed from scope on 11 Dec 2026).
