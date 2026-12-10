# ADR-0020: Keep the admin configuration screens in the QMS web app; build only the staff operation screens inside the HIS

- **Status:** Accepted; amends [ADR-0003](0003-staff-ui-vaadin7-inside-his.md) for SCR-19 and SCR-20
- **Date:** 2026-12-10
- **Deciders:** Rahimi
- **Tags:** architecture, delivery

## Context and problem

[ADR-0003](0003-staff-ui-vaadin7-inside-his.md) put every staff and admin screen inside the HIS in Vaadin 7. The admin configuration screens (SCR-19 stations, rules and ticket series; SCR-20 notifications and priority) set up the queue system only: they read and write QMS data through the admin API (API-A01..A06, API-A16..A20), need no HIS patient data, and are used by a few people in the IT unit and management, not by staff during clinic work. The ticket series settings (issuing locations, series, rules, counters, categories, preview, "registration counter first", self-payment toggle) already run in the Angular `staff-web` app and are covered by the browser test run (REQ-28, REQ-29, REQ-38). HIS work is the largest share of the estimate.

## Decision

We will keep the admin configuration screens SCR-19 and SCR-20 in the QMS `staff-web` app (route `/settings`) as a permanent part of the product, signed in through CAS (API-S19) with the ADMIN role. The staff operation screens SCR-11 to SCR-13 and SCR-21 stay inside the HIS in Vaadin 7 as decided in ADR-0003, and so do SCR-16 to SCR-18 (dashboard, reports, integration monitor) until decided otherwise. `staff-web` is no longer retired at the end of the pilot: its clinic, counter and pharmacy views are frozen once the Vaadin screens exist, and its settings views remain.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) Settings in QMS `staff-web`; operations in HIS | Settings already built and tested; no Vaadin rebuild; fewer HIS man-days; QMS config changes ship with QMS releases, not HIS change windows | Admins use a second web address (same CAS sign-on); two UI styles for staff who also administer |
| B Everything in HIS (ADR-0003 as written) | One application for every user | Rebuilds working screens in Vaadin 7; ties QMS configuration to HIS releases |
| C Move all staff screens out of the HIS | Least HIS work | Breaks REQ-21 "call from the patient record"; rejected |

## Consequences

- Positive: the HIS backlog loses the rules and notification screens; configuration changes do not wait for an HIS change window.
- Negative or accepted risk: admins open the QMS settings page separately; mitigated by CAS single sign-on and a link from the HIS menu.
- Follow-up: CAS login in `staff-web` replaces the development login outside `dev` (E9.9); E9.6 shrinks to SCR-16..18; E9.8 freezes the operation views only; `staff-web` must meet the security and operations rules of a production app ([spec/08](../spec/08-security-pdpa.md), [spec/09](../spec/09-nfr-operations.md)).

## References

- Settings screens in the browser test report (steps 39–44, 9 Dec 2026); [ADR-0003](0003-staff-ui-vaadin7-inside-his.md); [ADR-0009](0009-cas-to-internal-jwt.md); [ADR-0013](0013-nx-monorepo-angular-apps.md); [ADR-0018](0018-ticket-series-per-issuing-location.md).
