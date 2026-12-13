# Plan 09 · Database backup and restore (RB-03)

*Built and drilled on 13 December 2026 (review register M11). Promised by docs/plan/04 §4 and NFR-07: continuous WAL archiving, nightly base backup, nightly logical dump, 30-day retention, point-in-time recovery, a restore drill each quarter.*

## 1. What runs

| Piece | Where | What it does |
|---|---|---|
| WAL archiving | `postgres` service (`archive_mode=on`, `archive_timeout=300`) | Every finished WAL segment is copied to `/backups/wal`; at most 5 minutes of changes are ever un-archived (RPO ≤ 5 min) |
| Base backup | `db-backup` service, `infra/backup/backup.sh` | `pg_basebackup` (tar, gzip, WAL streamed) every night at `BACKUP_AT` (default 01:30) into `/backups/base/<timestamp>` |
| Logical dump | same | `pg_dump -Fc` every night into `/backups/dump/qms-<timestamp>.dump` with a SHA-256 checksum |
| Retention | same | Base backups and dumps older than `BACKUP_RETENTION_DAYS` (default 30) are deleted, with the WAL older than the oldest kept base backup |
| Network access | `infra/postgres/pg_hba.conf` | Password (SCRAM) for every network connection, including replication for `pg_basebackup` |

All of it lives in the `pg-backups` volume. On the first start the sidecar takes a backup at once.

## 2. Restore drill (each quarter, and after any change to the database or the backup set-up)

```bash
bash infra/backup/restore-drill.sh
```

It archives the open WAL segment, then in a throwaway container: (1) restores the latest base backup and replays the WAL archive to its end (point-in-time recovery), (2) restores the latest logical dump into an empty database, and prints both next to the live numbers. It ends with `drill: OK` or `drill: FAILED`. Keep the output as the drill record.

**First drill, 13 December 2026 (local stack):** live, PITR copy and dump copy all showed 18 migrations, 14 visits, 15 queue entries and the same latest event; dump checksum OK; `drill: OK`.

## 3. Real restores

- **Recover to a point in time** (bad deployment, accidental delete): stop qms-core; restore the base backup taken before the target into a new data directory; add `restore_command = 'cp /backups/wal/%f %p'`, `recovery_target_time = '<timestamp, facility time>'`, `recovery_target_action = 'promote'` and `recovery.signal` (as in `infra/backup/pitr-drill.sh`); start PostgreSQL; check; switch qms-core to it.
- **Rebuild from the logical dump** (new server, other PostgreSQL version): `createdb qms` and `pg_restore --no-owner -d qms <dump>`; then start qms-core (Flyway sees the schema is current).
- After any restore: the outbox relay re-sends unpublished rows (at-least-once), and the SSE clients reconnect and replay; no manual step for the displays.

## 4. Before UAT and production (decision with HSI IT)

- The `pg-backups` volume must not sit on the database's own disk. Options: a separate MyGovCloud volume or NFS share mounted at `/backups`, or object storage with WAL-G (same schedule, S3-compatible bucket, encryption at rest). Record the choice in the review register.
- Copy at least the nightly dump off-site (a second MyGovCloud region or HSI's backup system) for the 30-day retention.
- Alert when `pg_stat_archiver.failed_count` grows or the last base backup is older than 26 hours (Prometheus rule with postgres_exporter).
