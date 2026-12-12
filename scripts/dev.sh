#!/usr/bin/env bash
set -euo pipefail

export LEETNET_DB_HOST=127.0.0.1
export LEETNET_DB_NAME=leetnet_dev
export LEETNET_DB_USER=leetnet_dev
export LEETNET_DB_PASSWORD=leetnet_dev_only
export LEETNET_DB_PORT=0
export LEETNET_MIGRATIONS_DIR=./db/migrations
export LEETNET_INITIALIZER_IMAGE="${LEETNET_DEV_INITIALIZER_IMAGE:-leetnet-dev-initializer:0.1}"
export LEETNET_ADMIN_PASSWORD="${LEETNET_DEV_ADMIN_PASSWORD:-Admin}"

compose=(docker compose --env-file /dev/null --project-name "${LEETNET_DEV_PROJECT:-leetnet-dev}" -f compose.yaml -f compose.local.yaml)
"${compose[@]}" run --build --rm initialize

address=$("${compose[@]}" port db 5432)
export LEETNET_DB_PORT="${address##*:}"
unset LEETNET_ADMIN_PASSWORD LEETNET_DEV_ADMIN_PASSWORD
node scripts/build-server.mjs
export LEETNET_FILES_DIR="${LEETNET_DEV_FILES_DIR:-$PWD/.leetnet-dev/files}"
mkdir -p "$LEETNET_FILES_DIR"
export NODE_ENV=development
exec node build/server.mjs "$@" --hostname 127.0.0.1
