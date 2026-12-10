/**
 * Journey module: builds and advances a visit's station order from the sequencing rules (REQ-15..17,
 * docs/spec/03). Reacts to visit events in the same transaction and tells the queue which step is live.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Journey Engine")
package my.gov.moh.hqs.core.journey;
