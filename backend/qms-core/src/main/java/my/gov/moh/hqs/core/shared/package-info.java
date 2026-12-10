/**
 * Shared, open module: configuration, clock, error model, audit, outbox and small utilities used by every other
 * module (spec/04 §1, ADR-0005).
 */
@org.springframework.modulith.ApplicationModule(type = org.springframework.modulith.ApplicationModule.Type.OPEN)
package my.gov.moh.hqs.core.shared;
