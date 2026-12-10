# Plan 04 · Environments, CI/CD and operations set-up

**Purpose:** the environments from a developer laptop to the pilot production on MyGovCloud, the pipeline that moves code between them, and the operational baseline (secrets, backups, monitoring). Decisions: [ADR-0015](../adr/0015-compose-first-k3s-later.md) (Compose first), [ADR-0002](../adr/0002-maven-toolchains-java25-core-java8-client.md) (build).

## 1. Environments

> **6 Dec 2026:** production hosting (MyGovCloud or HSI's own servers) is decided once the system is ready (OQ-14, target week 14). Development and UAT run on the project team's infrastructure. The design below is written so the same Compose stack runs in either place.

| Environment | Where | Purpose | Data | Access |
|---|---|---|---|---|
| Local | Developer machine, `infra/docker-compose.yml` | Development and the skeleton demo | Canonical dataset seed; HIS mock | Developer |
| Dev | Project team server, Compose | Integration of merged work; nightly deploy | Synthetic; HIS mock, then a HIS test instance built from the HIS source with the outbox module | Team |
| UAT | Project team servers (app + data), Compose; HIS test instance with anonymised data, or HSI's HIS test instance if one exists | User acceptance with clinic and pharmacy staff; Vaadin screens in the HIS test instance | Anonymised HIS test data | Team, HSI testers |
| Production (pilot) | **To be decided (OQ-14):** either MyGovCloud VMs or two HSI servers: `qms-app-1` (core, adapter, worker, nginx, monitoring) and `qms-data-1` (PostgreSQL, Redis, RabbitMQ) | Pilot | Real | Operations; break-glass only |
| Edge node | Small server in the hospital LAN (clinic block); unnecessary if production runs on HSI servers in the same network | Relays displays and caches audio during outages (NFR-09) | None persistent | HSI IT |

Network: the gateway exposes only `/public/**` and `/device/**` to the internet and the hospital; `/staff/**` and `/admin/**` accept the HIS server IPs and the hospital VPN range; `/integration/**` and RabbitMQ are reachable only from the adapter's network. `his-adapter` reaches the HIS database (outbox and reference tables) over the hospital network with a dedicated database account limited to the QMS-owned tables and the read-only views ([ADR-0017](../adr/0017-in-house-his-integration.md)). If production is on MyGovCloud, that link runs over a site-to-site VPN; if on HSI servers, it stays inside the LAN.

## 2. Pipeline (GitLab CI)

| Stage | Jobs | Gate |
|---|---|---|
| build | `mvn -q -T1C verify` (Java 25 toolchain); `qms-client` on JDK 8; `nx affected -t lint,test,build` | All green |
| contract | OpenAPI lint; generated clients up to date (`git diff --exit-code`); event schema tests between adapter and core | Green |
| test | Unit; integration with Testcontainers (PostgreSQL, Redis, RabbitMQ); Modulith verification; frontend unit | Coverage ≥ 70 % on `qms-core` (NFR-19) |
| security | Trivy on images and dependencies; secret scan; SonarQube (from Phase B) | No critical findings |
| package | Build images (`qms-core`, `his-adapter`, `notification-worker`, `frontend-nginx`); tag with commit and version; push to Harbor | Signed images |
| deploy-dev | Compose pull and up on the dev VM over SSH; smoke test (health endpoints, one check-in on the mock) | Automatic on `main` |
| deploy-uat | Same, manual approval; database migration dry-run first | Release manager |
| deploy-prod | Same, manual approval in a maintenance window (after 18:00); migration applied; smoke test; rollback plan attached | Two approvers |

Database migrations are Flyway, forward-only; destructive changes are two releases apart (expand, migrate, contract). A release is rolled back by redeploying the previous image tags; the database is never rolled back in production.

## 3. Configuration and secrets

- Application configuration by environment variables and one `application-<env>.yaml` per service, committed without secrets.
- Secrets (database passwords, JWT signing key, VAPID keys, SMS gateway credentials, device key salt, HIS interface certificates) in the MyGovCloud secret store or a Vault instance on `qms-data-1`; injected at deploy; rotated per RB-06 at least every 180 days.
- Station, rule, template and device configuration is data, exported nightly from the admin API into `infra/config-export/` for disaster recovery (not for editing).

## 4. Backup and recovery

| Component | Method | RPO / RTO |
|---|---|---|
| PostgreSQL | WAL archiving to object storage every 5 min; nightly base backup; 30-day retention | 15 min / 4 h (pilot) |
| Redis | None (projection) | rebuilt on start |
| RabbitMQ | Durable queues on local disk; outbox is the source of truth | n/a |
| Images and config | Harbor; Git | n/a |
| Restore drill | Quarterly into UAT; documented in RB-03 | — |

## 5. Monitoring and alerting

- Prometheus scrapes all services, nginx, PostgreSQL, Redis and RabbitMQ exporters; Grafana dashboards listed in [spec/09 §4](../spec/09-nfr-operations.md); Alertmanager routes to the on-call phone and the team channel.
- Alert set from NFR-13; each alert links to its runbook (RB-01..RB-08).
- Synthetic checks every minute from inside the hospital (edge node) and from outside: tracker page load, TV snapshot endpoint, staff health.
- Log retention 30 days hot, 1 year archived; logs contain no identifiers ([spec/08 §6](../spec/08-security-pdpa.md)).

## 6. Release process

1. Feature branches → merge request → pipeline → review by one other developer.
2. `main` deploys to dev automatically; UAT releases weekly during Phase C; production releases in maintenance windows, at most twice a week during hypercare, then fortnightly.
3. Every production release has a change record (what, risk, rollback) approved by the release manager and HSI IT.
4. Version scheme `YYYY.MM.n`; the frontends display the version in a footer for support.

## 7. Phase 2 outlook

Move the application services to k3s on three VMs with Argo CD GitOps, keep PostgreSQL on a managed or replicated pair, add HTTP/2 ingress with sticky SSE routing, and introduce blue/green deploys to remove maintenance windows ([ADR-0015](../adr/0015-compose-first-k3s-later.md)).
