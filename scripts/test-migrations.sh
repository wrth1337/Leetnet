#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
test_dir=$(mktemp -d "$project_root/.lantern-migration-test.XXXXXX")
chmod 755 "$test_dir"
project_name="lantern-migration-test-$(basename "$test_dir" | tr '[:upper:].' '[:lower:]-')"
compose=(docker compose --project-name "$project_name" --file "$project_root/compose.yaml")
started=0

cleanup() {
  local result=$?
  trap - EXIT
  if (( started )); then
    if ! "${compose[@]}" down --volumes --remove-orphans; then
      echo "Could not fully remove the test database: $project_name" >&2
      result=1
    fi
  fi
  rm -rf -- "$test_dir"
  exit "$result"
}
trap cleanup EXIT

export LANTERN_DB_NAME=lantern_migration_test
export LANTERN_DB_USER=lantern_migration_test
export LANTERN_DB_PASSWORD=lantern_migration_test_only
export LANTERN_MIGRATIONS_DIR="$test_dir/applied"
mkdir "$LANTERN_MIGRATIONS_DIR" "$test_dir/altered"
cp "$project_root/tests/fixtures/migrations/V001__test_schema.sql" "$LANTERN_MIGRATIONS_DIR/"

sql() {
  "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" -d "$LANTERN_DB_NAME" -Atqc "$1"
}

assert_sql() {
  local actual
  actual=$(sql "$1")
  if [[ "$actual" != "$2" ]]; then
    echo "Unexpected database result: expected '$2', got '$actual'" >&2
    exit 1
  fi
}

echo 'Run the first migration on an empty test database'
started=1
"${compose[@]}" run --rm flyway migrate
assert_sql 'SELECT count(*) FROM flyway_schema_history WHERE version IS NOT NULL AND success' '1'
sql "INSERT INTO migration_test_groups VALUES (1, 'Testgruppe'); INSERT INTO migration_test_members VALUES (1, 1)"

echo 'Run migration again with no changes'
"${compose[@]}" run --rm flyway migrate | tee "$test_dir/second-migrate.log"
grep -qi 'No migration necessary' "$test_dir/second-migrate.log"
assert_sql 'SELECT count(*) FROM flyway_schema_history WHERE version IS NOT NULL AND success' '1'
assert_sql 'SELECT count(*) FROM migration_test_members' '1'

echo 'Validate the applied migration'
"${compose[@]}" run --rm flyway validate

echo 'Upgrade a populated test database'
cp "$project_root/tests/fixtures/migrations/V002__test_member_status.sql" "$LANTERN_MIGRATIONS_DIR/"
"${compose[@]}" run --rm flyway migrate
assert_sql "SELECT g.name || ':' || m.status FROM migration_test_members m JOIN migration_test_groups g ON g.id = m.group_id WHERE m.id = 1" 'Testgruppe:active'
assert_sql "SELECT is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'migration_test_members' AND column_name = 'status'" 'NO'
assert_sql "SELECT count(*) FROM pg_constraint WHERE conrelid = 'migration_test_members'::regclass AND contype = 'f'" '1'
assert_sql 'SELECT count(*) FROM flyway_schema_history WHERE version IS NOT NULL AND success' '2'

echo 'Detect a checksum mismatch in a modified copy'
cp "$LANTERN_MIGRATIONS_DIR/"*.sql "$test_dir/altered/"
printf '\n-- Deliberately modified test migration\n' >> "$test_dir/altered/V001__test_schema.sql"
export LANTERN_MIGRATIONS_DIR="$test_dir/altered"
if "${compose[@]}" run --rm flyway validate >"$test_dir/validate.log" 2>&1; then
  echo 'Expected validation to fail because the checksum changed.' >&2
  exit 1
fi
cat "$test_dir/validate.log"
if ! grep -qi 'Migration checksum mismatch' "$test_dir/validate.log"; then
  echo 'Validation failed without reporting the expected checksum mismatch.' >&2
  exit 1
fi
if ! grep -qi 'migration version 001' "$test_dir/validate.log"; then
  echo 'Validation reported a checksum mismatch for the wrong migration.' >&2
  exit 1
fi

echo 'Check application migrations on a populated database'
application_db=lantern_schema_test
"${compose[@]}" exec -T db createdb -U "$LANTERN_DB_USER" "$application_db"
export LANTERN_MIGRATIONS_DIR="$project_root/db/migrations"
application_flyway=("${compose[@]}" run --rm -e "FLYWAY_URL=jdbc:postgresql://db:5432/$application_db" flyway)
"${application_flyway[@]}" -target=1 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -f - < "$project_root/tests/fixtures/accounts-and-groups.sql"
"${application_flyway[@]}" -target=2 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -c "INSERT INTO installation (initial_admin_id, participant_group_id) SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'BÉNNY' AND g.name = 'Teilnehmer'"
"${application_flyway[@]}" -target=3 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -c "INSERT INTO sessions (token_hash, account_id, expires_at) SELECT decode(repeat('ab', 32), 'hex'), id, CURRENT_TIMESTAMP + INTERVAL '1 hour' FROM accounts WHERE nickname = 'BÉNNY'"
"${application_flyway[@]}" migrate
"${application_flyway[@]}" validate
preserved=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -Atqc "SELECT a.nickname || ':' || a.status || ':' || count(m.group_id) FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN groups g ON g.id = m.group_id WHERE a.nickname = 'BÉNNY' AND g.name IN ('Teilnehmer', 'Redaktion') GROUP BY a.id")
if [[ "$preserved" != 'Bénny:disabled:2' ]]; then
  echo "The upgrade failed to preserve account data or group memberships: $preserved" >&2
  exit 1
fi
grants=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -Atqc "SELECT count(*) FROM group_grants gg JOIN groups g ON g.id = gg.group_id WHERE g.name = 'Redaktion' AND gg.action_key = 'announcements.publish'")
if [[ "$grants" != '1' ]]; then
  echo "The upgrade failed to preserve group grants: $grants" >&2
  exit 1
fi
settings=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -Atqc "SELECT i.party_name || ':' || count(s.token_hash) FROM installation i JOIN sessions s ON s.account_id = i.initial_admin_id GROUP BY i.party_name")
if [[ "$settings" != 'LANtern:1' ]]; then
  echo "The upgrade failed to preserve the session or set the default LAN name: $settings" >&2
  exit 1
fi
if "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LANTERN_DB_USER" \
  -d "$application_db" -c "UPDATE installation SET party_name = '   '" >"$test_dir/invalid-name.log" 2>&1; then
  echo 'A blank LAN name should be rejected by PostgreSQL.' >&2
  exit 1
fi

echo 'All migration checks passed.'
