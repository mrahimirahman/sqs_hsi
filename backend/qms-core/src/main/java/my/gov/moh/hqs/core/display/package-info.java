/**
 * Display module: Server-Sent Event streams and polling snapshots for trackers, staff screens, TVs and door
 * displays (REQ-07, REQ-25, REQ-26, docs/spec/04 §6, ADR-0007). Fed by the outbox fan-out; never shows names on
 * public displays (INV-9).
 */
@org.springframework.modulith.ApplicationModule(displayName = "Display & Announcement")
package my.gov.moh.hqs.core.display;
