package my.gov.moh.hqs.notify;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Notification worker: consumes {@code qms.events} and sends Web Push with SMS fallback (docs/spec/07).
 * Profiles: {@code log} (skeleton: logs without PII), {@code webpush}, {@code sms}.
 */
@SpringBootApplication
@EnableScheduling
public class NotificationWorkerApplication {

    public static void main(String[] args) {
        SpringApplication.run(NotificationWorkerApplication.class, args);
    }
}
