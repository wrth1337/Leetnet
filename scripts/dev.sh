#!/usr/bin/env bash
set -euo pipefail

# --reset empties the development database, sets it up again and stops; see docs/development.md.
reset=false
if [[ "${1:-}" == "--reset" ]]; then reset=true; shift; fi

export LEETNET_DB_HOST=127.0.0.1
export LEETNET_DB_NAME=leetnet_dev
export LEETNET_DB_USER=leetnet_dev
export LEETNET_DB_PASSWORD=leetnet_dev_only
export LEETNET_DB_PORT=0
export LEETNET_MIGRATIONS_DIR=./db/migrations
export LEETNET_ADMIN_PASSWORD="${LEETNET_DEV_ADMIN_PASSWORD:-Admin}"

compose=(docker compose --env-file /dev/null --project-name "${LEETNET_DEV_PROJECT:-leetnet-dev}" -f compose.yaml -f compose.build.yaml -f compose.local.yaml)
if $reset; then
  "${compose[@]}" up -d --wait db
  # Only the development database, not the volume: a reused project name must not cost other data.
  in_db=("${compose[@]}" exec -T db)
  "${in_db[@]}" dropdb --force --if-exists --username "$LEETNET_DB_USER" --maintenance-db postgres "$LEETNET_DB_NAME"
  "${in_db[@]}" createdb --username "$LEETNET_DB_USER" --maintenance-db postgres "$LEETNET_DB_NAME"
fi
# Migrations and initialization run without building the application image.
"${compose[@]}" run --rm flyway

address=$("${compose[@]}" port db 5432)
export LEETNET_DB_PORT="${address##*:}"
node --conditions=react-server src/server/installation/cli.ts
export LEETNET_FILES_DIR="${LEETNET_DEV_FILES_DIR:-$PWD/.leetnet-dev/files}"
mkdir -p "$LEETNET_FILES_DIR"
# Demo data for an empty database. LEETNET_DEV_SEED=0 leaves it empty.
if [[ "${LEETNET_DEV_SEED:-1}" != "0" ]]; then
  node --conditions=react-server --import tsx tests/demo/cli.ts
fi
if $reset; then exit 0; fi
unset LEETNET_ADMIN_PASSWORD LEETNET_DEV_ADMIN_PASSWORD
node scripts/build-server.mjs
export NODE_ENV=development
exec node build/server.mjs "$@" --hostname 127.0.0.1
