#!/bin/sh
# What the API image can do. `exec` makes Node the main process, so it receives the stop signal itself.
#   serve                     start the API (the default)
#   migrate                   bring the database to the current schema and add missing roles and settings; run it on every deploy
#   seed                      also add the catalogue (and demo people and orders outside production), see prisma/seed.ts
#   admin <email> [name]      create the first Super Admin, reads ADMIN_PASSWORD or asks for a password
set -eu
command=${1:-serve}
[ $# -gt 0 ] && shift
case "$command" in
  serve) exec node --enable-source-maps dist/main.js ;;
  migrate)
    cd node_modules/@luxora/database
    node_modules/.bin/prisma migrate deploy
    SEED_CATALOG=false exec node dist/seed.js ;;
  seed) exec node node_modules/@luxora/database/dist/seed.js ;;
  admin) exec node dist/cli/create-admin.js "$@" ;;
  *) exec "$command" "$@" ;;
esac
