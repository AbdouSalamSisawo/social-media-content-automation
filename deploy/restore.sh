#!/usr/bin/env bash
# Restores the studio's database from a deploy/backup.sh archive. This REPLACES
# everything in the database, so it asks first.
#
#   deploy/restore.sh backups/studio-20270101T031500Z.dump
set -euo pipefail

cd "$(dirname "$0")/.."
dump="${1:?Usage: deploy/restore.sh <backup file>}"
[ -f "$dump" ] || { echo "No such file: $dump" >&2; exit 1; }

read -r -p "Replace the current database with $dump? Type 'restore' to continue: " answer
[ "$answer" = "restore" ] || { echo "Cancelled."; exit 1; }

echo "Stopping the studio so nothing writes during the restore..."
docker compose stop app

docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$dump"

echo "Starting the studio (it applies any newer migrations on start)..."
docker compose start app
echo "Restored $dump."
