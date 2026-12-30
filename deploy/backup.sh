#!/usr/bin/env bash
# Backs up the studio's database from the compose stack into ./backups, as a
# compressed pg_dump archive, and deletes archives older than KEEP_DAYS.
#
#   deploy/backup.sh                 # run from the repository root on the server
#   KEEP_DAYS=30 deploy/backup.sh
#
# Schedule it daily with cron, for example:
#   15 3 * * * cd /opt/content-studio && deploy/backup.sh >> backups/backup.log 2>&1
#
# Media lives in the R2/S3 bucket, not here: turn on the bucket's own
# versioning or replication for that. Copy ./backups off the server too.
set -euo pipefail

cd "$(dirname "$0")/.."
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p backups
chmod 700 backups

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="backups/studio-${stamp}.dump"

# Inside the container, pg_dump reads the user and database from the image's env.
docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"' > "${out}.partial"
mv "${out}.partial" "$out"
chmod 600 "$out"
echo "Saved $out ($(du -h "$out" | cut -f1))"

find backups -name 'studio-*.dump' -type f -mtime +"$KEEP_DAYS" -print -delete
