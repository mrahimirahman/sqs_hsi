/**
 * API module: HTTP controllers that compose several modules (kiosk and public visit endpoints). Depends on
 * visit, queue, admin, shared and security; nothing depends on it, so it never closes a cycle.
 */
@org.springframework.modulith.ApplicationModule(displayName = "API")
package my.gov.moh.hqs.core.api;
