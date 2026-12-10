/**
 * Payment module: self-check-in with payment (REQ-39..42, ADR-0019, docs/spec/13). Asks the HIS to open the
 * encounter and compute the fee, collects the fee through iPayment, records the payment and the receipt in the HIS,
 * and only then lets the visit module issue the queue number.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Payment")
package my.gov.moh.hqs.core.payment;
