# ADR-0019: Open the HIS encounter automatically and collect the fee through iPayment at self-check-in

- **Status:** Accepted (direction from the Hospital Director, flow confirmed by the HSI liaison on 9 Dec 2026; scope and budget approved by HOD IT on 11 Dec 2026, iPayment application to JANM in week 1 — [source/hod-it-approval-2026-12-11](../source/hod-it-approval-2026-12-11.md))
- **Progress:** kiosk path and poster-QR phone path (SCR-10, no kiosk) built in the walking skeleton on 10 Dec 2026 against mock HIS service calls and a mock iPayment ([spec/13 §12](../spec/13-self-payment.md)); the real endpoints and the real gateway wait for the HOD IT budget decision and JANM onboarding (OQ-22)
- **Date:** 2026-12-09
- **Deciders:** Rahimi; HOD IT HSI for budget
- **Tags:** integration, payment, scope

## Context and problem

The Hospital Director asked for self-payment at check-in. HSI confirmed the flow: the patient scans the QR code and searches by MRN or IC; if the appointment is within one hour, the encounter is opened automatically and the patient pays; then the patient receives the queue number. HSI uses **iPayment**, the Federal Government electronic receipt system of Jabatan Akauntan Negara, which offers online banking, cards, e-wallets and DuitNow QR.

Until now the QMS never wrote to the HIS ([ADR-0017](0017-in-house-his-integration.md), REQ-34), and the pilot excluded payment collection. The HIS opens the outpatient encounter and its bill in one transaction (`PatientEncounterProcess.insertOP` → `insertGetBillMaster`, then `insertBillPaymentWithReceipt` when paid), and the fee and exemptions are HIS logic.

## Decision

1. The HIS gains two service calls, reachable only from the QMS: open the encounter from an appointment (HIS-01) and record a payment with its receipt (HIS-02). They reuse the existing registration and payment code so fees, exemptions, receipts and revenue stay HIS logic.
2. The QMS orchestrates: it checks eligibility, calls HIS-01, sends the patient to the iPayment hosted page, confirms the result by callback **and** server-side re-query, calls HIS-02, then issues the queue number.
3. A queue number is issued only when the fee is zero or the payment is recorded; a confirmed payment always yields a number even if HIS-02 must be retried.
4. The kiosk offers DuitNow QR from iPayment instead of a card terminal.
5. REQ-34 is amended: the QMS still never writes HIS tables directly; it asks the HIS to act through these service calls.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| A (chosen) HIS service calls + iPayment hosted page, orchestrated by the QMS | Fees and receipts stay in the HIS; no card data in the QMS; patient pays on own phone; uses the hospital's existing gateway | First REST endpoints in the HIS; needs iPayment onboarding for HSI's system (OQ-22) |
| B QMS writes the encounter and payment rows itself | No HIS endpoint | Duplicates fee and receipt rules; breaks ADR-0017 and REQ-34; audit risk |
| C HIS screen for self-registration, QMS only issues the number | Simple QMS | Patient flow split across two apps; no phone path |
| D Card terminals on kiosks | Familiar to patients | Terminal per kiosk, bank contract, certification; extra hardware cost |

## Consequences

- Positive: the registration counter queue shrinks; patients pay without queuing; the counter handles exceptions only.
- Negative or accepted risk: about 60 extra man-days (HIS 22, back end 16, front end 10, QA 8, lead 3, DevOps 1) and a dependency on iPayment onboarding and sandbox access; refunds and reconciliation need the finance unit.
- Follow-up: spec/13; REQ-39..42; EC-26..31; OQ-22..27; proposal revision with the budget options.

## References

- spec/13-self-payment.md; spec/05-his-integration.md §2; source record of 9 Dec 2026.
- Jabatan Akauntan Negara Malaysia, e-Pembayaran / iPayment: https://km.anm.gov.my/Aset%20Pengetahuan%20Bahagian/e-Pembayaran.pdf
