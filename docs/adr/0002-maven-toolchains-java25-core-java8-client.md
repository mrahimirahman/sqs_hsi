# ADR-0002: Use Maven with toolchains; Java 25 for the core, Java 8 for qms-client

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** delivery, architecture

## Context and problem

The backend is Spring Boot 4 (Java 17 minimum, `jakarta.*`). The staff screens run inside the HIS on JDK 8 with `javax.*` and must call the QMS REST API through a small Java library, `qms-client`, that the HIS vendor may need to consume as a plain artifact. One build must therefore produce artefacts for two Java generations without mixing dependencies (NFR-17).

## Decision

We will use a Maven multi-module build (`backend/`) with the Maven toolchains plugin: `qms-core`, `his-adapter`, `notification-worker` and `qms-api` compile with Java 25 (LTS, September 2025); `qms-client` compiles with `release 8`, depends only on the JDK's HTTP client and a minimal JSON library, and is published to the project's Maven repository for the HIS build. If the MyGovCloud base images do not offer Java 25, the core falls back to Java 21 without further decision.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Maven + toolchains | What the HIS vendor's Vaadin 7 stack uses; simplest artifact for the vendor; BOM management via Spring Boot parent | Slower incremental builds than Gradle |
| B Gradle with per-module toolchains | Faster builds; cleaner multi-JDK configuration | Less familiar to the vendor; an extra tool for a Java 8 team |
| C Two repositories, two builds | Full isolation | Contract drift between client and API; two pipelines |

## Consequences

- Positive: one `mvn verify` builds everything; the OpenAPI contract in `qms-api` generates both the server stubs and the Java 8 client.
- Negative or accepted risk: care needed to keep `qms-client` free of `jakarta.*`, Spring and Vaadin; a CI job builds it on JDK 8 to prove it (NFR-17).
- Follow-up: skeleton step T-01.

## References

- Spring Boot 4.1 release notes (Java 17+); Vaadin 7 extended maintenance; Maven toolchains plugin.
