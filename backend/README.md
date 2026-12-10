# HQS backend

Maven multi-module build (Spring Boot 4.2, Java 21 locally / 25 on target hosts, Spring Modulith 2.2). See `docs/plan/01-walking-skeleton.md`.

| Module | What | Port |
|---|---|---|
| `qms-api` | OpenAPI contract (`src/main/resources/openapi.yaml`), served by the core at `/api/v1/openapi.yaml` | — |
| `qms-core` | The modulith: visit, journey, queue, display, analytics, admin, integration, shared, security | 8080 |
| `his-adapter` | HIS integration; profile `mock` publishes canonical events from the canonical dataset | 8081 |
| `notification-worker` | Consumes `qms.events`; profile `log` writes one line per notification | 8082 |
| `qms-client` | Java 8 client for the Vaadin 7 screens inside the HIS (no Spring, no jakarta) | — |

## Run locally

```bash
docker compose -f ../infra/docker-compose.yml up -d          # PostgreSQL, Redis, RabbitMQ, Prometheus, Grafana
mvn -q -DskipTests package
mvn -pl qms-core spring-boot:run            # profile dev: Flyway migrates and seeds HSI, dev login enabled
mvn -pl his-adapter spring-boot:run         # profile mock
mvn -pl notification-worker spring-boot:run # profile log
python ../scripts/demo.py                   # the demo script of plan/01 §6
```

Environment variables (defaults in each `application.yml`): `QMS_DB_URL`, `QMS_DB_USER`, `QMS_DB_PASSWORD`, `QMS_REDIS_HOST`, `QMS_RABBIT_HOST`, `QMS_RABBIT_USER`, `QMS_RABBIT_PASSWORD`, `QMS_JWT_SECRET` (≥ 32 chars), `QMS_PUBLIC_BASE_URL`, `QMS_FACILITY`.

Ports 8080–8082 already taken on your machine? Run the jars with another port and point the demo at them:

```bash
java -jar qms-core/target/qms-core-0.1.0-SNAPSHOT.jar --spring.profiles.active=dev --server.port=8090
java -jar his-adapter/target/his-adapter-0.1.0-SNAPSHOT.jar --server.port=8091
java -jar notification-worker/target/notification-worker-0.1.0-SNAPSHOT.jar --server.port=8092
QMS_CORE_URL=http://localhost:8090 QMS_ADAPTER_URL=http://localhost:8091 python ../scripts/demo.py
```

Dev credentials: `POST /api/v1/auth/dev-login` (profile `dev` only); device keys `dev-kiosk-1`, `dev-tv-1`, `dev-tv-2`, `dev-door-1` (seeded hashed in `device`).

## Tests

`mvn verify` runs unit tests, the Modulith structure test (T-02), the OpenAPI contract test and the end-to-end walking-skeleton test (`WalkingSkeletonIT`), which starts PostgreSQL and RabbitMQ with Testcontainers (Docker required). `qms-client` tests run against the JDK's HTTP server on Java 8 semantics.

## Conventions

- JSON is snake_case (`spring.jackson.property-naming-strategy`), errors are RFC 9457 with a `code` (spec/04 §7).
- Every state change writes `outbox_event` in the same transaction (ADR-0005); `OutboxRelay` publishes to RabbitMQ and fans out to SSE.
- Cross-module calls go through public types in a module's root package; the Modulith test fails on cycles.
- Named constants in `HqsProperties.Queue` match `docs/spec/02-queue-algorithm.md` §1.
- Spring Boot 4.2 starter names: `spring-boot-starter-rabbitmq` is the classic `RabbitTemplate` / `@RabbitListener` client used here; the `spring-boot-starter-amqp` and `spring-boot-starter-amqp-rabbitmq` starters are the AMQP 1.0 clients and do not provide `RabbitTemplate`.
- `OutboxRelay` opens its own transaction per pass (`TransactionTemplate`, `REQUIRES_NEW`) because it is triggered from an after-commit listener and the scheduler inside the same bean; a proxy-based `@Transactional` would silently not apply and every event would be re-sent each second.
