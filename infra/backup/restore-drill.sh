#!/usr/bin/env bash
# Restore drill (RB-03): proves the backups of this stack can be restored, without touching the live database.
#   bash infra/backup/restore-drill.sh
# 1. forces the current WAL segment into the archive, 2. restores the latest base backup + WAL (point-in-time
# recovery) and the latest logical dump inside a throwaway container, 3. prints the restored copies next to the live
# numbers. Run it after go-live once a quarter into UAT (docs/plan/04 §4); keep the output as the drill record.
set -euo pipefail
cd "$(dirname "$0")/../.."
export MSYS_NO_PATHCONV=1

echo "== live database"
docker exec hqs-postgres psql -U qms -d qms -tAc "select pg_switch_wal()" >/dev/null   # archive the open WAL segment now
sleep 3
docker exec hqs-postgres psql -U qms -d qms -tAc "select 'LIVE: migrations=' || (select max(version::int) from flyway_schema_history) || ' visits=' || (select count(*) from visit) || ' queue_entries=' || (select count(*) from queue_entry) || ' latest_event=' || coalesce((select max(created_at)::text from outbox_event), '')"

echo "== restore drill (throwaway container)"
docker run --rm \
  -v hqs_pg-backups:/backups:ro \
  -v "$(pwd)/infra/backup/pitr-drill.sh:/drill.sh:ro" \
  --entrypoint sh postgres:16-alpine /drill.sh
