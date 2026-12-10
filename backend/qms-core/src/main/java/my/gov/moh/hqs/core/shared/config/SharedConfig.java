package my.gov.moh.hqs.core.shared.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

/** Beans every module shares. The {@link Clock} is injected so tests can fix time (plan/01 §9). */
@Configuration
public class SharedConfig {

    @Bean
    public Clock clock(HqsProperties props) {
        return Clock.system(props.zone());
    }
}
