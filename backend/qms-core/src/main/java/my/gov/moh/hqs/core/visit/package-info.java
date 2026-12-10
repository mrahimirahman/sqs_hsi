/**
 * Visit module: patients, appointments and orders mirrored from the HIS, the Visit itself, its journey steps and
 * patient tokens (docs/spec/01 §2.2–2.3, REQ-01, REQ-03, REQ-13). Check-in publishes {@code VisitCheckedIn}; the
 * journey module builds the steps in the same transaction.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Visit")
package my.gov.moh.hqs.core.visit;
