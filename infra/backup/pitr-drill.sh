#!/bin/sh
# Restore drill, run inside a throwaway postgres:16-alpine container by restore-drill.sh (RB-03, NFR-07).
# 1. Point-in-time recovery: latest base backup + the WAL archive, replayed to the end of the archive.
# 2. Logical restore: the latest pg_dump into an empty database.
# Each restored copy answers the same checks; the wrapper compares them with the live database.
set -eu
B=/backups
WORK=/var/lib/postgresql/drill

base=$(ls -1 "$B/base" | sort | tail -1)
dump=$(ls -1 "$B/dump"/*.dump | sort | tail -1)
echo "base backup: $base"
echo "logical dump: $(basename "$dump")"
(cd "$B/dump" && sha256sum -c "$(basename "$dump").sha256" >/dev/null) && echo "dump checksum: ok"

# ---- 1. PITR ---------------------------------------------------------------------------------------------------
rm -rf "$WORK" && mkdir -p "$WORK"
tar -xzf "$B/base/$base/base.tar.gz" -C "$WORK"
mkdir -p "$WORK/pg_wal"
tar -xzf "$B/base/$base/pg_wal.tar.gz" -C "$WORK/pg_wal"
# replay every archived WAL segment, then open the database (end of archive = latest recoverable point)
cat >> "$WORK/postgresql.auto.conf" <<EOF
restore_command = 'cp $B/wal/%f %p'
recovery_target_action = 'promote'
archive_mode = 'off'
hba_file = '$WORK/pg_hba.conf'
EOF
printf 'local all all trust\n' > "$WORK/pg_hba.conf"
touch "$WORK/recovery.signal"
chown -R postgres:postgres "$WORK" && chmod 700 "$WORK"
su-exec postgres pg_ctl -D "$WORK" -o "-c listen_addresses='' -c port=5499" -w -t 300 start >/tmp/pitr.log 2>&1 || { cat /tmp/pitr.log; exit 1; }
for i in $(seq 1 120); do
  [ "$(su-exec postgres psql -p 5499 -h /var/run/postgresql -U "${POSTGRES_USER:-qms}" -d qms -tAc 'select pg_is_in_recovery()' 2>/dev/null)" = "f" ] && break
  sleep 1
done
DRILL_USER="${POSTGRES_USER:-qms}"   # the restored cluster keeps the live superuser
q() { su-exec postgres psql -p 5499 -h /var/run/postgresql -U "$DRILL_USER" -d qms -tAc "$1"; }
check() { [ -n "$1" ] || { echo "drill: FAILED ($2 returned nothing)"; exit 1; }; }
pitr_migrations=$(q 'select max(version::int) from flyway_schema_history'); check "$pitr_migrations" "PITR"
echo "PITR: in_recovery=$(q 'select pg_is_in_recovery()') migrations=$(q 'select max(version::int) from flyway_schema_history') visits=$(q 'select count(*) from visit') queue_entries=$(q 'select count(*) from queue_entry') latest_event=$(q 'select max(created_at) from outbox_event')"
su-exec postgres pg_ctl -D "$WORK" -m fast -w stop >/dev/null

# ---- 2. logical restore ------------------------------------------------------------------------------------------
rm -rf "$WORK" && mkdir -p "$WORK" && chown postgres:postgres "$WORK" && chmod 700 "$WORK"
su-exec postgres initdb -D "$WORK" -U postgres >/dev/null
su-exec postgres pg_ctl -D "$WORK" -o "-c listen_addresses='' -c port=5499" -w start >/dev/null
su-exec postgres createdb -p 5499 -h /var/run/postgresql qms
DRILL_USER=postgres
su-exec postgres pg_restore -p 5499 -h /var/run/postgresql -d qms --no-owner --no-privileges "$dump"
dump_migrations=$(q 'select max(version::int) from flyway_schema_history'); check "$dump_migrations" "logical restore"
echo "DUMP: migrations=$(q 'select max(version::int) from flyway_schema_history') visits=$(q 'select count(*) from visit') queue_entries=$(q 'select count(*) from queue_entry') latest_event=$(q 'select max(created_at) from outbox_event')"
su-exec postgres pg_ctl -D "$WORK" -m fast -w stop >/dev/null
rm -rf "$WORK"
echo "drill: OK"
