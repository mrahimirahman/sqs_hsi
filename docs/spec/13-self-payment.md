# 13 · Self-check-in with automatic encounter and self-payment

**Owns:** the self-payment flow at check-in (REQ-39..REQ-42): when the QMS asks the HIS to open the encounter, how the fee is collected through iPayment, when the queue number is issued, and what happens when any of it fails. Ticket series stay in [02 §8](02-queue-algorithm.md); HIS capture points stay in [05](05-his-integration.md); screens are listed in [06](06-screens.md).

**Source:** direction from the Hospital Director, confirmed by the HSI liaison on 9 Dec 2026 ([source record](../source/hsi-self-payment-direction-2026-12-09.md)). The decision is [ADR-0019](../adr/0019-auto-encounter-and-ipayment-at-check-in.md).

## 1. The flow HSI confirmed

1. The patient scans the QR code (poster at the entrance or the kiosk) and searches by MRN or IC.
2. If an appointment today is within the check-in window (`CHECK_IN_WINDOW_MIN`, 60 minutes), the HIS opens the encounter automatically and the patient pays the registration fee.
3. The patient receives the queue number.

Outside the window, with no appointment, or when anything below fails, the patient goes to the registration counter as today.

## 2. Who does what

| Step | Owner | Notes |
|---|---|---|
| Identify the patient and the appointment | QMS (existing API-D01 / API-P01) | Same lookup as check-in today |
| Check the window and the eligibility rules | QMS | Window, appointment status, no open encounter, payment category allowed for self-service (§4) |
| Open the encounter and the bill | **HIS**, through a new HIS service call (§5) | Reuses the outpatient registration path that already creates `encounters` and `bill_master` in one transaction; the HIS computes the fee and any exemption |
| Collect the money | **iPayment** (Jabatan Akauntan Negara), hosted payment page | FPX / DuitNow online banking, cards, e-wallets, DuitNow QR. The QMS never sees card or bank data |
| Record the payment and the official receipt | **HIS**, through a second HIS service call | Reuses `insertBillPaymentWithReceipt` with a new payment mode for iPayment; revenue posted as today |
| Issue the queue number | QMS | Only after the payment is confirmed, or straight away when the fee is zero |
| Skip the registration counter | QMS journey | The paid visit starts at the clinic; the FIRST rule (registration counter first) does not apply to it |

## 3. Sequence

```mermaid
sequenceDiagram
  actor P as Patient (phone or kiosk)
  participant Q as qms-core
  participant H as HIS service (hiskkm)
  participant I as iPayment (JANM)
  P->>Q: identify (MRN or IC)
  Q-->>P: appointment today, within window: "Daftar & bayar"
  P->>Q: confirm
  Q->>H: open encounter (reserve_id, idempotency key)
  H-->>Q: encounter_id, bill_master_id, amount, exempt?
  alt amount = 0 (exempt)
    Q-->>P: queue number
  else amount > 0
    Q->>I: create payment (bill ref, amount, return + callback URLs)
    I-->>P: hosted payment page (FPX, card, e-wallet, DuitNow QR)
    P->>I: pay
    I->>Q: callback (signed) + browser return
    Q->>I: re-query status (never trust the browser return alone)
    Q->>H: record payment (bill_master_id, iPayment ref, amount)
    H-->>Q: receipt no
    Q-->>P: queue number + receipt no
  end
```

## 4. Eligibility for self-payment (checked before the HIS is called)

| Rule | Default | Owner of the answer |
|---|---|---|
| Appointment today, status SCHEDULED or CONFIRMED, start within `CHECK_IN_WINDOW_MIN` | 60 minutes before, until the end of the clinic session | Settled by HSI ("within 1 hour") |
| No encounter already open for this appointment | Otherwise skip to the queue number (already registered) | QMS rule |
| Payment category allowed for self-service | Citizens paying the standard fee and exempt patients; foreigners, guarantee letters (GL), deposits and FPP go to the counter | OQ-23 |
| Patient details complete in the HIS (IC, address, payment category) | Otherwise counter | QMS rule; the HIS reports what is missing |
| Self-payment switched on for the issuing location | `self_payment_enabled` per issuing location (settings screen) | Admin |

## 5. HIS service calls (new, HIS side)

The HIS has no REST endpoints today ([05 §2](05-his-integration.md)). Two small endpoints are added to the HIS backend, reachable only from the QMS server address with client credentials, and both idempotent on the QMS key.

| Id | Call | Does | Returns |
|---|---|---|---|
| HIS-01 | `POST /his-api/v1/encounters/from-appointment` | Opens the outpatient encounter for `reserve_id` through the same process as the registration screen, with the payment left open; writes the outbox rows (ENC_A01, DFT_P03) as usual | `encounter_id`, `bill_master_id`, `amount_due`, `exempt`, `payment_category`, or a reason code why it cannot |
| HIS-02 | `POST /his-api/v1/bills/{bill_master_id}/payments` | Records the iPayment payment with the receipt, a new payment mode `IPAYMENT`, the iPayment transaction reference and the paid time; posts revenue | `receipt_no`, `bill_payment_id` |
| HIS-03 | `POST /his-api/v1/encounters/{encounter_id}/cancel-unpaid` | Used only when the patient abandons payment and the hospital wants unpaid self-registrations cancelled (OQ-25) | status |

Each call carries `Idempotency-Key`; a repeat returns the first result. The HIS keeps its own audit trail; the QMS logs the call and outcome against the Visit.

## 6. Payment states (QMS)

`PaymentIntent`: one per Visit and bill.

| State | Meaning | Next |
|---|---|---|
| CREATED | Bill known, iPayment request not yet made | PENDING, NOT_REQUIRED |
| NOT_REQUIRED | Amount zero (exempt) | — |
| PENDING | Patient sent to iPayment | PAID, FAILED, EXPIRED, CANCELLED |
| PAID | iPayment confirmed by callback or re-query | RECORDED |
| RECORDED | HIS returned the receipt number; queue number issued | — |
| RECORD_FAILED | Paid at iPayment but the HIS call failed | Retried every minute; alert after 3 tries; never charged twice |
| FAILED / CANCELLED / EXPIRED | Not paid (declined, patient cancelled, `PAYMENT_TIMEOUT_MIN` passed) | New attempt, or counter |

A queue number is issued only from NOT_REQUIRED or RECORDED. A paid patient is never left without a number: RECORD_FAILED still issues the number (the payment is safe at iPayment and the HIS record is retried), and the counter sees the case in the monitor.

## 7. Constants (defaults, adjustable in settings)

| Name | Default | Meaning |
|---|---|---|
| `CHECK_IN_WINDOW_MIN` | 60 | Existing check-in window ([02](02-queue-algorithm.md)) |
| `PAYMENT_TIMEOUT_MIN` | 15 | Time on the iPayment page before the intent expires |
| `PAYMENT_REQUERY_SEC` | 30 | Status re-query interval while PENDING without a callback |
| `PAYMENT_MAX_ATTEMPTS` | 3 | Attempts per Visit before the patient is sent to the counter |

## 8. Channels

- **Patient phone (main path):** the QR poster opens the patient PWA; the iPayment page opens in the same browser and returns to the tracker.
- **Kiosk:** the kiosk shows an iPayment **DuitNow QR** for the patient to scan with a banking or e-wallet app, so no card terminal is needed. Card payment at the kiosk would need a payment terminal per kiosk and is not in this scope.
- **Counter:** unchanged; cash and every case §4 excludes.

## 9. Receipt, reconciliation and refunds

- The official receipt number comes from the HIS (HIS-02) and is shown on the phone and on the kiosk slip. Whether iPayment also issues its own e-receipt to the patient is OQ-24.
- Daily reconciliation: the iPayment settlement report is matched against HIS `bill_payment` rows with mode `IPAYMENT`; mismatches appear in a report for the finance unit.
- Refunds (appointment cancelled after payment, duplicate payment) are done by the hospital's finance process in the HIS and iPayment, not by the QMS (OQ-25).

## 10. Security and privacy

- No card, bank or e-wallet data passes through the QMS; iPayment hosts the page.
- The amount always comes from the HIS; the browser never sends an amount.
- The iPayment callback is verified (signature or checksum as iPayment specifies) and confirmed by a server-side re-query before HIS-02 is called.
- HIS-01..03 accept calls only from the QMS server address with client credentials; every call is audited.
- Payment records keep the Visit, bill reference, amount, iPayment reference and times; no IC number.

## 11. Edge cases

EC-26..EC-31 in [10](10-edge-cases.md).

*Requirements covered: REQ-39, REQ-40, REQ-41, REQ-42.*
