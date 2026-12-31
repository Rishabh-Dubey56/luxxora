#!/bin/sh
# Copies the whole database into one compressed file and checks that the file can be read back.
#
#   DATABASE_URL=postgresql://...  BACKUP_DIR=/backups  KEEP_DAYS=14  sh backup.sh
#
# Needs pg_dump of the same major version as the server, or a newer one. The file holds customer names and
# addresses, so keep it private and copy it to storage outside this machine. See docs/deployment.md.
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
dir=${BACKUP_DIR:-./backups}
keep=${KEEP_DAYS:-14}

umask 077
mkdir -p "$dir"
file="$dir/luxora-$(date -u +%Y%m%dT%H%M%SZ).dump"
# A half-written file never carries the final name, so whatever is named *.dump is complete.
trap 'rm -f "$file.part"' EXIT
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="$file.part" "$DATABASE_URL"
tables=$(pg_restore --list "$file.part" | grep -c ' TABLE DATA ' || true)
[ "$tables" -gt 0 ] || { echo "The backup holds no tables" >&2; exit 1; }
mv "$file.part" "$file"
echo "Wrote $file ($(du -h "$file" | cut -f1), $tables tables)"

find "$dir" -name 'luxora-*.dump' -mtime "+$keep" -print -exec rm -f {} \;
