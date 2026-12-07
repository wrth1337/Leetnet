#!/usr/bin/env bash
set -euo pipefail

export LANTERN_DB_HOST=127.0.0.1
export LANTERN_DB_NAME=lantern_dev
export LANTERN_DB_USER=lantern_dev
export LANTERN_DB_PASSWORD=lantern_dev_only
export LANTERN_DB_PORT=0
export LANTERN_MIGRATIONS_DIR=./db/migrations
export LANTERN_INITIALIZER_IMAGE="${LANTERN_DEV_INITIALIZER_IMAGE:-lantern-dev-initializer:0.1}"
export LANTERN_ADMIN_PASSWORD="${LANTERN_DEV_ADMIN_PASSWORD:-Admin}"

compose=(docker compose --env-file /dev/null --project-name "${LANTERN_DEV_PROJECT:-lantern-dev}" -f compose.yaml -f compose.local.yaml)
"${compose[@]}" run --build --rm initialize

address=$("${compose[@]}" port db 5432)
export LANTERN_DB_PORT="${address##*:}"
unset LANTERN_ADMIN_PASSWORD LANTERN_DEV_ADMIN_PASSWORD
node scripts/build-server.mjs
export LANTERN_FILES_DIR="${LANTERN_DEV_FILES_DIR:-$PWD/.lantern-dev/files}"
mkdir -p "$LANTERN_FILES_DIR"
export NODE_ENV=development
exec node build/server.mjs "$@" --hostname 127.0.0.1
