#!/bin/sh
# Loads a backup into an empty database. It stops when the database already holds tables, so it can never
# overwrite a live shop: restore next to it, compare, then point DATABASE_URL at the restored copy.
#
#   createdb -h host -U user luxora_restored
#   DATABASE_URL=postgresql://user:password@host/luxora_restored  sh restore.sh backups/luxora-20270101T020000Z.dump
set -eu
: "${DATABASE_URL:?Set DATABASE_URL}"
file=${1:?Name the backup file}
[ -r "$file" ] || { echo "Cannot read $file" >&2; exit 1; }

ask() { psql "$DATABASE_URL" --no-psqlrc --quiet --tuples-only --no-align --command "$1"; }
found=$(ask "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[ "$found" -eq 0 ] || { echo "This database already holds $found tables. Restore into an empty one." >&2; exit 1; }

# All or nothing: an error leaves the database empty.
pg_restore --dbname="$DATABASE_URL" --no-owner --no-privileges --exit-on-error --single-transaction "$file"
echo "Restored $(ask 'SELECT count(*) FROM "User"') accounts, $(ask 'SELECT count(*) FROM "Order"') orders and $(ask 'SELECT count(*) FROM "Payment"') payments."
