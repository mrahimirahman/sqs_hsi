#!/bin/sh
# QMS database backups (docs/plan/04 §4, NFR-07, review register M11). Runs in the db-backup sidecar.
#
#   /backups/wal   continuous WAL archive, written by PostgreSQL itself (archive_command, at most every 5 minutes)
#   /backups/base  nightly physical base backup (pg_basebackup, tar + gzip): base + WAL = point-in-time recovery
#   /backups/dump  nightly logical dump (pg_dump custom format): portable, restores into any PostgreSQL 16
#
# Retention BACKUP_RETENTION_DAYS (default 30). WAL older than the oldest kept base backup is removed with it.
# A base backup and a dump are taken at start-up when none exists yet, then every day at BACKUP_AT (default 01:30).
# The restore drill (infra/backup/restore-drill.sh) proves that both can be restored.
set -eu

B=/backups
DB="${POSTGRES_DB:-qms}"
USER="${POSTGRES_USER:-qms}"
RET="${BACKUP_RETENTION_DAYS:-30}"
AT="${BACKUP_AT:-01:30}"
export PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

prepare() {
  mkdir -p "$B/base" "$B/dump" "$B/wal"
  chown -R 70:70 "$B"            # uid 70 = postgres in the alpine image; the database writes WAL here
  chmod 700 "$B/base" "$B/dump" "$B/wal"
}

wait_for_db() {
  until pg_isready -h postgres -U "$USER" -d "$DB" -q; do sleep 3; done
}

run_backup() {
  ts=$(date +%Y%m%dT%H%M%S)
  echo "$(date -Iseconds) backup $ts starting"
  pg_basebackup -h postgres -U "$USER" -D "$B/base/$ts" -Ft -z -X stream -c fast --label "qms-$ts"
  pg_dump -h postgres -U "$USER" -d "$DB" -Fc -f "$B/dump/qms-$ts.dump"
  (cd "$B/dump" && sha256sum "qms-$ts.dump" > "qms-$ts.dump.sha256")
  echo "$(date -Iseconds) backup $ts done: base $(du -sh "$B/base/$ts" | cut -f1), dump $(du -sh "$B/dump/qms-$ts.dump" | cut -f1)"
  prune
  chown -R 70:70 "$B"
}

prune() {
  find "$B/base" -mindepth 1 -maxdepth 1 -type d -mtime +"$RET" -exec rm -rf {} +
  find "$B/dump" -type f -mtime +"$RET" -delete
  oldest=$(ls -1 "$B/base" 2>/dev/null | sort | head -1 || true)
  if [ -n "$oldest" ]; then
    # WAL segments written before the oldest kept base backup are no longer needed for any recovery
    find "$B/wal" -type f ! -newer "$B/base/$oldest" -delete
  fi
}

seconds_until() {
  now=$(date +%s)
  target=$(date -d "$(date +%Y-%m-%d) $1" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  echo $((target - now))
}

prepare
wait_for_db
if [ -z "$(ls -A "$B/base" 2>/dev/null)" ]; then
  run_backup
fi
while true; do
  s=$(seconds_until "$AT")
  echo "$(date -Iseconds) next backup in ${s}s (at $AT)"
  sleep "$s"
  wait_for_db
  run_backup || echo "$(date -Iseconds) backup FAILED"
done
