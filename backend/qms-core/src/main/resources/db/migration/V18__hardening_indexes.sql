-- Hardening (13 Dec 2026, architecture review): indexes for the per-call lookups and for the outbox fan-out window.

-- currentAtServicePoint / lastDoneAt run on every call-next
create index if not exists ix_queue_entry_service_point on queue_entry (service_point_id, status);

-- door-display replay (replayForServicePoint) and the SSE fan-out window (recent events by creation time)
create index if not exists ix_outbox_service_point on outbox_event (service_point_id, seq);
create index if not exists ix_outbox_created on outbox_event (created_at);

-- retention jobs (DataRetention): idempotency keys older than two days
create index if not exists ix_idempotency_created on idempotency_key (created_at);
