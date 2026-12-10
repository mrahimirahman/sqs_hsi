package my.gov.moh.hqs.core.shared.web;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import my.gov.moh.hqs.core.shared.security.Hashing;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.function.Supplier;

/**
 * {@code Idempotency-Key} support (docs/spec/04 §1): the first response for a key is stored for 24 h and
 * replayed on a repeat; a different request under the same key is refused with 422.
 */
@Component
public class IdempotencyGuard {

    @Entity
    @Table(name = "idempotency_key")
    public static class Record {
        @Id
        @Column(name = "key")
        private String key;
        @Column(name = "request_hash", nullable = false)
        private String requestHash;
        @Column(nullable = false)
        private int status;
        private String body;
        @Column(name = "created_at", nullable = false)
        private Instant createdAt;

        protected Record() {
        }

        Record(String key, String requestHash, int status, String body, Instant createdAt) {
            this.key = key;
            this.requestHash = requestHash;
            this.status = status;
            this.body = body;
            this.createdAt = createdAt;
        }
    }

    public interface Records extends JpaRepository<Record, String> {
    }

    public record Stored(int status, String body) {
    }

    private final Records records;
    private final ObjectMapper json;
    private final Clock clock;

    public IdempotencyGuard(Records records, ObjectMapper json, Clock clock) {
        this.records = records;
        this.json = json;
        this.clock = clock;
    }

    /** Returns the stored response for a repeated key, or runs the action and stores its result. */
    @Transactional(propagation = Propagation.REQUIRED)
    public <T> Stored run(String key, String fingerprint, int statusOnSuccess, Supplier<T> action) {
        String hash = Hashing.sha256Hex(fingerprint);
        if (key != null && !key.isBlank()) {
            Optional<Record> existing = records.findById(key);
            if (existing.isPresent()) {
                if (!existing.get().requestHash.equals(hash)) {
                    throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "IDEMPOTENCY_MISMATCH", "Idempotency-Key was used with a different request");
                }
                return new Stored(existing.get().status, existing.get().body);
            }
        }
        T result = action.get();
        String body = result == null ? null : json.writeValueAsString(result);
        int status = result == null ? HttpStatus.NO_CONTENT.value() : statusOnSuccess;
        if (key != null && !key.isBlank()) {
            records.save(new Record(key, hash, status, body, Instant.now(clock)));
        }
        return new Stored(status, body);
    }
}
