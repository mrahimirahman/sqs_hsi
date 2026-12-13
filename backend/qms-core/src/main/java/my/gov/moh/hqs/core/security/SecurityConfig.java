package my.gov.moh.hqs.core.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

/** Authorization rules by path prefix (docs/spec/04 §2). */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final my.gov.moh.hqs.core.shared.config.HqsProperties props;

    public SecurityConfig(my.gov.moh.hqs.core.shared.config.HqsProperties props) {
        this.props = props;
    }

    @Bean
    SecurityFilterChain api(HttpSecurity http, AuthFilter authFilter) throws Exception {
        http.csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsSource()))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(e -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .addFilterBefore(authFilter, UsernamePasswordAuthenticationFilter.class)
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/api/v1/public/**", "/api/v1/auth/**", "/api/v1/integration/health", "/api/v1/openapi.yaml", "/api/v1/payments/ipayment/callback",
                                "/actuator/health/**", "/actuator/info", "/actuator/prometheus", "/error").permitAll()
                        // each device kind reaches only its own endpoints (docs/spec/08 §2): a TV key cannot check patients in
                        .requestMatchers("/api/v1/device/kiosk/**").hasRole("KIOSK")
                        .requestMatchers("/api/v1/device/displays/**").hasRole("TV")
                        .requestMatchers("/api/v1/device/doors/**").hasRole("DOOR")
                        .requestMatchers("/api/v1/device/**").hasAuthority("TYPE_DEVICE")
                        .requestMatchers("/api/v1/integration/**").hasAuthority("TYPE_HIS")
                        .requestMatchers("/api/v1/admin/**").hasAnyRole("ADMIN", "MANAGEMENT")
                        .requestMatchers("/api/v1/staff/**").hasAuthority("TYPE_STAFF")
                        .anyRequest().authenticated());
        return http.build();
    }

    private CorsConfigurationSource corsSource() {
        CorsConfiguration c = new CorsConfiguration();
        // production lists the facility's origins (QMS_CORS_ORIGINS); the apps are served same-origin by nginx anyway
        java.util.List<String> origins = new java.util.ArrayList<>(props.getSecurity().getCorsAllowedOrigins());
        String own = publicOrigin(props.getPublicBaseUrl());
        if (own != null && !origins.contains(own)) {
            origins.add(own); // the apps' own origin (QMS_PUBLIC_BASE_URL) is always allowed
        }
        c.setAllowedOriginPatterns(origins);
        c.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        c.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept", "Accept-Language", "Idempotency-Key", "Last-Event-ID",
                "X-Device-Key", "X-Acting-User", "X-Acting-Location", "X-Request-Id"));
        c.setExposedHeaders(List.of("X-Request-Id"));
        UrlBasedCorsConfigurationSource s = new UrlBasedCorsConfigurationSource();
        s.registerCorsConfiguration("/**", c);
        return s;
    }

    static String publicOrigin(String base) {
        try {
            java.net.URI u = java.net.URI.create(base);
            return u.getScheme() == null || u.getHost() == null ? null : u.getScheme() + "://" + u.getHost() + (u.getPort() > 0 ? ":" + u.getPort() : "");
        } catch (RuntimeException e) {
            return null;
        }
    }
}
