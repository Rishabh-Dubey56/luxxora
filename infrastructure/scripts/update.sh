#!/bin/sh
# Updates a shop that runs on this server with compose.production.yml, without taking it offline. Pull the new
# version first, then run this in infrastructure/deployment, with COMPOSE_FILE and COMPOSE_ENV_FILES exported:
#
#   git pull
#   sh ../scripts/update.sh
#
# It stops at the first problem, and the old version keeps running.
set -eu

# Starts a new container beside every old one, and stops the old ones once the new ones answer.
replace() {
  old=$(docker compose ps -q "$1")
  [ -n "$old" ] || { echo "$1 is not running. Start the shop with: docker compose up -d --wait"; exit 1; }
  twice=$(($(echo "$old" | wc -l) * 2))
  if ! docker compose up -d --no-build --no-deps --no-recreate --scale "$1=$twice" --wait "$1"; then
    docker compose logs --tail 20 "$1" || true
    docker compose ps -aq "$1" | grep -vF "$old" | xargs -r docker rm -f >/dev/null
    echo "The new $1 did not start. The old version keeps running."
    exit 1
  fi
  # There can be several ids, so they are not in quotes.
  # shellcheck disable=SC2086
  docker stop $old >/dev/null
  # shellcheck disable=SC2086
  docker rm $old >/dev/null
}

docker compose build
docker compose run --rm backup
docker compose run --rm migrate
replace api
replace web
# Anything else that changed, such as the settings of Caddy.
docker compose up -d --no-build --wait
echo "The new version is running."
