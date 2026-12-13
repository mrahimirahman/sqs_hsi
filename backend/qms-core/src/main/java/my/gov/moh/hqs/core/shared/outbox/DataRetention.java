package my.gov.moh.hqs.core.shared.outbox;

import my.gov.moh.hqs.core.shared.config.AdvisoryLocks;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Nightly retention (docs/spec/08 §7): published outbox rows carry event payloads with queue and visit details and
 * are needed only for SSE replay (24 h) and diagnosis, so they are kept 7 days; idempotency keys 2 days. One instance
 * at a time (advisory lock).
 */
@Component
public class DataRetention {

    private static final Logger log = LoggerFactory.getLogger(DataRetention.class);

    private final JdbcTemplate jdbc;
    private final AdvisoryLocks locks;

    public DataRetention(JdbcTemplate jdbc, AdvisoryLocks locks) {
        this.jdbc = jdbc;
        this.locks = locks;
    }

    @Scheduled(cron = "${hqs.retention.cron:0 40 2 * * *}", zone = "${hqs.timezone:Asia/Kuala_Lumpur}")
    @Transactional
    public void purge() {
        if (!locks.tryLock("data-retention")) {
            return;
        }
        int outbox = jdbc.update("delete from outbox_event where published_at is not null and created_at < now() - interval '7 days'");
        int keys = jdbc.update("delete from idempotency_key where created_at < now() - interval '2 days'");
        log.info("retention: {} outbox rows, {} idempotency keys removed", outbox, keys);
    }
}
