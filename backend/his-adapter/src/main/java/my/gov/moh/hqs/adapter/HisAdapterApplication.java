package my.gov.moh.hqs.adapter;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * HIS integration adapter. Profiles: {@code mock} publishes canonical events from fixtures (walking skeleton);
 * {@code outbox} tails the HIS-side {@code his_qms_mirth} table (pilot, ADR-0017).
 */
@SpringBootApplication
@EnableScheduling
public class HisAdapterApplication {

    public static void main(String[] args) {
        SpringApplication.run(HisAdapterApplication.class, args);
    }
}
