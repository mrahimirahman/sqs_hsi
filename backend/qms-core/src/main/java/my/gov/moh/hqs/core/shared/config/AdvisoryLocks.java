package my.gov.moh.hqs.core.shared.config;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * PostgreSQL transaction-scoped advisory locks for scheduled jobs that must not overlap, within one instance or across
 * several. The lock is held until the surrounding transaction commits or rolls back, so a second run cannot start
 * before the first run's rows are visible.
 */
@Component
public class AdvisoryLocks {

    private final JdbcTemplate jdbc;

    public AdvisoryLocks(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** True when this transaction now holds the lock named {@code key}; false when another transaction holds it. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean tryLock(String key) {
        Boolean got = jdbc.queryForObject("select pg_try_advisory_xact_lock(hashtext(?))", Boolean.class, key);
        return Boolean.TRUE.equals(got);
    }
}
