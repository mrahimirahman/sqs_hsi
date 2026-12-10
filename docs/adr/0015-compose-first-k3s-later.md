# ADR-0015: Run the pilot on Docker Compose on MyGovCloud VMs; move to k3s after the pilot

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi
- **Tags:** delivery

## Context and problem

MyGovCloud@PDSA provides virtual machines; a managed Kubernetes offering is not assumed. The pilot has three application services plus PostgreSQL, Redis and RabbitMQ, operated by a small team. Kubernetes brings rolling updates and self-healing but also operational weight.

## Decision

We will deploy the pilot with Docker Compose on two MyGovCloud VMs (application and data), with images from Harbor, deployments driven by GitLab CI, nightly backups and point-in-time recovery for PostgreSQL. Argo CD and k3s are introduced for Phase 2 (lab) once the pilot is stable, when rolling updates and multi-node resilience justify them. Local development uses the same Compose file.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Compose first, k3s later | Smallest operational surface for the pilot; identical local and pilot topology | Updates cause short downtime (planned outside opening hours); manual failover |
| B k3s from day one | Rolling updates; self-healing; Argo CD GitOps | Cluster operations for a small team during the riskiest phase |
| C Managed Kubernetes | Least ops | Not assumed available on MyGovCloud for this project |

## Consequences

- Positive: faster pilot setup; fewer moving parts to debug during hypercare.
- Negative or accepted risk: NFR-01 at 99.0 % for the pilot (not 99.5 %); planned maintenance windows after 18:00.
- Follow-up: plan/04-environments-cicd.md; migration to k3s as a Phase 2 task.

## References

- MyGovCloud service catalogue; architecture summary "Runtime".
