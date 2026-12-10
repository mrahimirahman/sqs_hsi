/**
 * Admin module: facility, station, service point, priority category, sequencing rule and device configuration
 * (REQ-28, docs/spec/01 §2.1). Other modules read this configuration through the public repositories and
 * {@link my.gov.moh.hqs.core.admin.StationService}.
 */
@org.springframework.modulith.ApplicationModule(displayName = "Admin / Config")
package my.gov.moh.hqs.core.admin;
