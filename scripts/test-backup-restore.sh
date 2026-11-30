#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
test_dir=$(mktemp -d "$project_root/.lantern-backup-test.XXXXXX")
project_name="lantern-backup-test-$(basename "$test_dir" | tr '[:upper:].' '[:lower:]-')"
export LANTERN_DB_NAME=lantern_backup_test
export LANTERN_DB_USER=lantern_backup_test
export LANTERN_DB_PASSWORD=lantern_backup_test_only
export LANTERN_ADMIN_PASSWORD=lantern_admin_test_only
export LANTERN_MIGRATIONS_DIR="$project_root/db/migrations"
export LANTERN_INITIALIZER_IMAGE="$project_name:test"
export LANTERN_WEB_IMAGE="$project_name-web:test"
export LANTERN_WEB_BIND_ADDRESS=127.0.0.1
export LANTERN_WEB_PORT=0
compose=(docker compose --env-file /dev/null --project-name "$project_name" --file "$project_root/compose.yaml")
started=0
image_built=0
web_image_built=0

cleanup() {
  local result=$?
  trap - EXIT
  if (( started )); then
    if ! "${compose[@]}" down --volumes --remove-orphans; then
      echo "Could not remove the backup test database: $project_name" >&2
      result=1
    fi
  fi
  if (( image_built )); then
    if ! docker image rm "$LANTERN_INITIALIZER_IMAGE"; then
      echo "Could not remove the backup test image: $LANTERN_INITIALIZER_IMAGE" >&2
      result=1
    fi
  fi
  if (( web_image_built )); then
    if ! docker image rm "$LANTERN_WEB_IMAGE"; then
      echo "Could not remove the backup test image: $LANTERN_WEB_IMAGE" >&2
      result=1
    fi
  fi
  rm -rf -- "$test_dir"
  exit "$result"
}
trap cleanup EXIT

sql() {
  local database=$1
  "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" -d "$database" -Atqc "$2"
}

"${compose[@]}" build initialize
image_built=1
started=1
"${compose[@]}" run --rm initialize
sql "$LANTERN_DB_NAME" "
  INSERT INTO groups (name) VALUES ('Redaktion');
  INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    VALUES ('Gast', 'Gast', 'Beispiel', 'test-only-hash', 'disabled');
  INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Gast' AND g.name IN ('Teilnehmer', 'Redaktion');
  INSERT INTO actions (key) VALUES ('posts.publish');
  INSERT INTO group_grants (group_id, action_key)
    SELECT id, 'posts.publish' FROM groups WHERE name = 'Redaktion';
  UPDATE installation SET party_name = 'Northcon';
"

memberships_query="SELECT a.nickname || ':' || g.name || ':' || a.status FROM group_memberships m JOIN accounts a ON a.id = m.account_id JOIN groups g ON g.id = m.group_id ORDER BY a.id, g.id"
accounts_query="SELECT id || ':' || nickname || ':' || password_hash || ':' || status || ':' || is_admin FROM accounts ORDER BY id"
groups_query="SELECT g.id || ':' || g.name || ':' || coalesce(gg.action_key, '') FROM groups g LEFT JOIN group_grants gg ON gg.group_id = g.id ORDER BY g.id, gg.action_key"
installation_query="SELECT initial_admin_id || ':' || participant_group_id || ':' || party_name FROM installation"
expected_memberships=$'Admin:Teilnehmer:active\nGast:Teilnehmer:disabled\nGast:Redaktion:disabled'
source_memberships=$(sql "$LANTERN_DB_NAME" "$memberships_query")
source_accounts=$(sql "$LANTERN_DB_NAME" "$accounts_query")
source_groups=$(sql "$LANTERN_DB_NAME" "$groups_query")
source_installation=$(sql "$LANTERN_DB_NAME" "$installation_query")
if [[ "$source_memberships" != "$expected_memberships" ]]; then
  echo 'Backup fixture does not contain the expected accounts and memberships.' >&2
  exit 1
fi

# These commands mirror the documented backup and restore to a new database.
"${compose[@]}" build web
web_image_built=1
"${compose[@]}" up --pull never --no-build -d
"${compose[@]}" stop web
umask 077
( set -o noclobber; "${compose[@]}" exec -T db sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl' > "$test_dir/lantern-backup.dump" )
test -s "$test_dir/lantern-backup.dump"
"${compose[@]}" exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" lantern_restore_test'
"${compose[@]}" exec -T db sh -c 'exec pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d lantern_restore_test' < "$test_dir/lantern-backup.dump"

if [[ "$(sql lantern_restore_test "$memberships_query")" != "$source_memberships" ]] ||
   [[ "$(sql lantern_restore_test "$accounts_query")" != "$source_accounts" ]] ||
   [[ "$(sql lantern_restore_test "$groups_query")" != "$source_groups" ]]; then
  echo 'Restored accounts, groups, passwords or relationships differ from the source.' >&2
  exit 1
fi
if [[ "$source_installation" != *':Northcon' ]] ||
   [[ "$(sql lantern_restore_test "$installation_query")" != "$source_installation" ]]; then
  echo 'The restored installation or LAN name differs from the source.' >&2
  exit 1
fi
if "${compose[@]}" exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" lantern_restore_test' >"$test_dir/existing-database.log" 2>&1; then
  echo 'The restore target should not overwrite an existing database.' >&2
  exit 1
fi
if sql lantern_restore_test 'INSERT INTO group_memberships (account_id, group_id) VALUES (-1, -1)' >"$test_dir/foreign-key.log" 2>&1; then
  echo 'The restored foreign keys did not reject an invalid membership.' >&2
  exit 1
fi
if ! grep -qi 'foreign key' "$test_dir/foreign-key.log"; then
  echo 'The invalid membership failed for an unexpected reason.' >&2
  exit 1
fi
"${compose[@]}" run --no-deps --rm -e 'FLYWAY_URL=jdbc:postgresql://db:5432/lantern_restore_test' flyway validate
"${compose[@]}" run --no-deps --rm -e LANTERN_DB_NAME=lantern_restore_test initialize

# Repoint a separate test installation at the restored database and sign in.
export LANTERN_DB_NAME=lantern_restore_test
"${compose[@]}" up --pull never --no-build -d
address=$("${compose[@]}" port web 3000)
node --input-type=module - "http://$address" <<'NODE'
import assert from 'node:assert/strict';

const origin = process.argv[2];
const deadline = Date.now() + 30_000;
let ready = false;
while (Date.now() < deadline) {
  try {
    ready = (await fetch(origin, { signal: AbortSignal.timeout(2_000) })).ok;
    if (ready) break;
  } catch {
    // The production server may still be starting.
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
assert.ok(ready, 'The restored webapp did not start.');
const login = await fetch(`${origin}/login`, {
  method: 'POST', headers: { Origin: origin },
  body: new URLSearchParams({ nickname: 'Admin', password: 'lantern_admin_test_only' }),
  redirect: 'manual',
});
assert.equal(login.status, 303);
assert.equal(login.headers.get('location'), '/account');
const cookie = login.headers.get('set-cookie');
assert.ok(cookie);
const account = await fetch(`${origin}/account`, { headers: { Cookie: cookie.split(';', 1)[0] } });
assert.equal(account.status, 200);
const html = await account.text();
assert.match(html, /Teilnehmer/);
assert.match(html, /Northcon/);
NODE
if [[ "$(sql lantern_backup_test "$memberships_query")" != "$source_memberships" ]]; then
  echo 'The original database changed during the restore.' >&2
  exit 1
fi
echo 'Backup and restore verification passed.'
