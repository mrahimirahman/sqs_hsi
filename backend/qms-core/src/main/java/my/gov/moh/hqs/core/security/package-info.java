/**
 * Security module (open): staff JWT, device keys, the acting-user headers from the HIS, development login
 * (docs/spec/08 §2, ADR-0009). Patient tokens are resolved by the visit module's TokenService.
 */
@org.springframework.modulith.ApplicationModule(type = org.springframework.modulith.ApplicationModule.Type.OPEN)
package my.gov.moh.hqs.core.security;
