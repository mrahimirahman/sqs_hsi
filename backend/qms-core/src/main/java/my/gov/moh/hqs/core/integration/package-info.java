/**
 * Integration module: consumes canonical HIS events from RabbitMQ (MSG-01..08) and applies them through the
 * visit module; records every message for the monitor (REQ-30, REQ-33, docs/spec/05, ADR-0004).
 */
@org.springframework.modulith.ApplicationModule(displayName = "HIS Integration")
package my.gov.moh.hqs.core.integration;
