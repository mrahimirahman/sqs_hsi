# ADR-0009: Authenticate staff through the existing CAS 3.6 and issue an internal QMS JWT

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Rahimi; hospital constraint: CAS 3.6 is the existing SSO
- **Tags:** security

## Context and problem

Staff already sign in to the HIS through CAS 3.6. The QMS API must know who is acting (audit, REQ-24) and which stations they may operate, both when a Vaadin screen inside the HIS calls the API and, in the skeleton, when the temporary staff-web calls it. CAS tickets are single-use and short-lived; validating one on every API call is impractical.

## Decision

We will accept a CAS service ticket once (API-S19), validate it against CAS 3.6 through Spring Security CAS, and issue a QMS-signed JWT (RS256, `STAFF_JWT_TTL`) carrying roles and station ids. Vaadin screens obtain the JWT server-side within the HIS session and call the API through `qms-client`; the service account that `qms-client` uses is identified separately and the acting user is recorded in the audit log. The skeleton uses a development login (API-S20) that is disabled outside the `dev` profile.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) CAS once → JWT | Reuses hospital identity; stateless API; short TTL limits exposure | Role and station mapping must be maintained in the QMS (or read from CAS attributes) |
| B Validate CAS proxy tickets per call | No QMS tokens | Chatty; CAS 3.6 proxy flows are fragile; latency on every command |
| C Separate QMS user store | Independent of CAS | Second password for staff; contradicts "one system" |

## Consequences

- Positive: audit shows the real staff member even when the HIS server is the caller.
- Negative or accepted risk: revocation is by TTL and CAS logout, not instant; acceptable at 8 h with station scoping.
- Follow-up: CAS attribute mapping agreed with HSI IT in discovery.

## References

- spec/08-security-pdpa.md §2; Spring Security CAS.
