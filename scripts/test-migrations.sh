#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
test_dir=$(mktemp -d "$project_root/.leetnet-migration-test.XXXXXX")
chmod 755 "$test_dir"
project_name="leetnet-migration-test-$(basename "$test_dir" | tr '[:upper:].' '[:lower:]-')"
compose=(docker compose --project-name "$project_name" --file "$project_root/compose.yaml" --file "$project_root/compose.build.yaml")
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

export LEETNET_DB_NAME=leetnet_migration_test
export LEETNET_DB_USER=leetnet_migration_test
export LEETNET_DB_PASSWORD=leetnet_migration_test_only
export LEETNET_MIGRATIONS_DIR="$test_dir/applied"
mkdir "$LEETNET_MIGRATIONS_DIR" "$test_dir/altered"
cp "$project_root/tests/fixtures/migrations/V001__test_schema.sql" "$LEETNET_MIGRATIONS_DIR/"

sql() {
  "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" -d "$LEETNET_DB_NAME" -Atqc "$1"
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
cp "$project_root/tests/fixtures/migrations/V002__test_member_status.sql" "$LEETNET_MIGRATIONS_DIR/"
"${compose[@]}" run --rm flyway migrate
assert_sql "SELECT g.name || ':' || m.status FROM migration_test_members m JOIN migration_test_groups g ON g.id = m.group_id WHERE m.id = 1" 'Testgruppe:active'
assert_sql "SELECT is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'migration_test_members' AND column_name = 'status'" 'NO'
assert_sql "SELECT count(*) FROM pg_constraint WHERE conrelid = 'migration_test_members'::regclass AND contype = 'f'" '1'
assert_sql 'SELECT count(*) FROM flyway_schema_history WHERE version IS NOT NULL AND success' '2'

echo 'Detect a checksum mismatch in a modified copy'
cp "$LEETNET_MIGRATIONS_DIR/"*.sql "$test_dir/altered/"
printf '\n-- Deliberately modified test migration\n' >> "$test_dir/altered/V001__test_schema.sql"
export LEETNET_MIGRATIONS_DIR="$test_dir/altered"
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
application_db=leetnet_schema_test
"${compose[@]}" exec -T db createdb -U "$LEETNET_DB_USER" "$application_db"
export LEETNET_MIGRATIONS_DIR="$project_root/db/migrations"
application_flyway=("${compose[@]}" run --rm -e "FLYWAY_URL=jdbc:postgresql://db:5432/$application_db" flyway)
"${application_flyway[@]}" -target=1 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -f - < "$project_root/tests/fixtures/accounts-and-groups.sql"
"${application_flyway[@]}" -target=2 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "INSERT INTO installation (initial_admin_id, participant_group_id) SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'BÉNNY' AND g.name = 'Teilnehmer'"
"${application_flyway[@]}" -target=3 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "INSERT INTO sessions (token_hash, account_id, expires_at) SELECT decode(repeat('ab', 32), 'hex'), id, CURRENT_TIMESTAMP + INTERVAL '1 hour' FROM accounts WHERE nickname = 'BÉNNY'"
"${application_flyway[@]}" -target=7 migrate
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "INSERT INTO posts (author_id, title, body) SELECT id, 'Netzwerk und Strom', 'Text' FROM accounts WHERE nickname = 'BÉNNY'"
"${application_flyway[@]}" -target=8 migrate
# State after 0.1-19: a second admin by flag, and a group named like the new admin group with a grant and a non-admin member.
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "INSERT INTO accounts (nickname, first_name, last_name, password_hash, is_admin) VALUES ('Orga', 'Olga', 'Orga', 'test-hash-5', true); INSERT INTO groups (name) VALUES ('admin'); INSERT INTO group_grants (group_id, action_key) SELECT id, 'posts.publish' FROM groups WHERE name = 'admin'; INSERT INTO group_memberships (account_id, group_id) SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'BWirth2' AND g.name = 'admin'"
"${application_flyway[@]}" -target=10 migrate
app_sql() {
  "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" -d "$application_db" -Atqc "$1"
}
# State after 0.1-19n: the post is a menu entry, one announcement is active, one withdrawn, and two groups hold the old page right.
app_sql "UPDATE posts SET navigation_added_at = '2026-11-01 10:00:00+00';
  INSERT INTO posts (author_id, title, body, is_announcement) SELECT id, 'Pizza bis 19 Uhr', 'Küche', true FROM accounts WHERE nickname = 'BÉNNY';
  INSERT INTO posts (author_id, title, body, is_announcement, withdrawn_at) SELECT id, 'Frühstück', 'Brötchen', true, '2026-11-02 08:00:00+00' FROM accounts WHERE nickname = 'Orga';
  INSERT INTO group_grants (group_id, action_key) SELECT id, 'posts.publish' FROM groups WHERE name IN ('Redaktion', 'Teilnehmer')"
content_before=$(app_sql "SELECT string_agg(id || ':' || author_id || ':' || title || ':' || is_announcement || ':' || coalesce(navigation_added_at::text, '-') || ':' || coalesce(withdrawn_at::text, '-'), ',' ORDER BY id) FROM posts")
"${application_flyway[@]}" -target=11 migrate
content_after=$(app_sql "SELECT string_agg(entry, ',' ORDER BY id) FROM (
  SELECT id, id || ':' || author_id || ':' || title || ':false:' || coalesce(navigation_added_at::text, '-') || ':-' AS entry FROM pages
  UNION ALL SELECT id, id || ':' || author_id || ':' || title || ':true:-:' || coalesce(withdrawn_at::text, '-') FROM announcements) content")
if [[ "$content_after" != "$content_before" || "$(app_sql 'SELECT count(*) FROM pages')/$(app_sql 'SELECT count(*) FROM announcements')" != '1/2' ]]; then
  echo "The split failed to keep pages, announcements, ids, menu entries and withdrawals: $content_before -> $content_after" >&2
  exit 1
fi
if [[ "$(app_sql "SELECT to_regclass('public.posts') IS NULL")" != 't' ]]; then
  echo 'The upgrade left the shared posts table behind.' >&2
  exit 1
fi
page_grants=$(app_sql "SELECT (SELECT string_agg(key, '+' ORDER BY key) FROM actions) || ',' || string_agg(g.name || ':' || grants, ',' ORDER BY g.name) FROM groups g
  JOIN LATERAL (SELECT string_agg(action_key, '+' ORDER BY action_key) AS grants FROM group_grants WHERE group_id = g.id) gg ON grants IS NOT NULL")
if [[ "$page_grants" != 'announcements.publish+pages.publish,Redaktion:announcements.publish+pages.publish,Teilnehmer:pages.publish' ]]; then
  echo "The upgrade failed to rename posts.publish to pages.publish with every grant: $page_grants" >&2
  exit 1
fi
# Both kinds draw new ids from one sequence above every existing id, so an old /posts/<id> address stays unambiguous.
migrated_max_id=$(app_sql "SELECT max(id) FROM (SELECT id FROM pages UNION ALL SELECT id FROM announcements) content")
new_ids=$(app_sql "WITH page AS (INSERT INTO pages (author_id, title, body) SELECT initial_admin_id, 'Neu', 'Text' FROM installation RETURNING id),
  announcement AS (INSERT INTO announcements (author_id, title, body) SELECT initial_admin_id, 'Neu', 'Text' FROM installation RETURNING id)
  SELECT (SELECT id FROM page) > $migrated_max_id AND (SELECT id FROM announcement) > $migrated_max_id AND (SELECT id FROM page) <> (SELECT id FROM announcement)")
if [[ "$new_ids" != 't' ]]; then
  echo 'New pages and announcements must get ids above all migrated ones and never share one.' >&2
  exit 1
fi
# State after 0.1-19p: two menu entries whose order differs from their ids, and one page outside the menu.
app_sql "INSERT INTO pages (author_id, title, body, navigation_added_at) SELECT initial_admin_id, title, 'Text', added::timestamptz FROM installation,
  (VALUES ('Anreise', '2026-10-01 10:00:00+00'), ('Regeln', NULL)) AS extra(title, added)"
pages_before=$(app_sql "SELECT string_agg(id || ':' || title || ':' || coalesce(navigation_added_at::text, '-'), ',' ORDER BY id) FROM pages")
menu_before=$(app_sql "SELECT string_agg(title, ',' ORDER BY navigation_added_at, id) FROM pages WHERE navigation_added_at IS NOT NULL")
"${application_flyway[@]}" -target=12 migrate
pages_after=$(app_sql "SELECT string_agg(id || ':' || title || ':' || coalesce(navigation_added_at::text, '-'), ',' ORDER BY id) FROM pages WHERE parent_id IS NULL")
menu_after=$(app_sql "SELECT string_agg(title, ',' ORDER BY position, id) FROM pages WHERE navigation_added_at IS NOT NULL")
if [[ "$pages_after" != "$pages_before" || "$menu_after" != "$menu_before" || "$menu_after" != Anreise,* ]]; then
  echo "The page hierarchy upgrade failed to keep pages or the menu order: $menu_before -> $menu_after, $pages_before -> $pages_after" >&2
  exit 1
fi
if [[ "$(app_sql "WITH page AS (INSERT INTO pages (author_id, title, body) SELECT initial_admin_id, 'Zuletzt', 'Text' FROM installation RETURNING position)
  SELECT position > (SELECT max(position) FROM pages) FROM page")" != 't' ]]; then
  echo 'New pages must be appended behind all migrated positions.' >&2
  exit 1
fi
app_sql "UPDATE pages SET parent_id = (SELECT id FROM pages WHERE title = 'Regeln') WHERE title = 'Neu'"
if app_sql "UPDATE pages SET parent_id = (SELECT id FROM pages WHERE title = 'Neu') WHERE title = 'Zuletzt'" >"$test_dir/second-level.log" 2>&1; then
  echo 'PostgreSQL should reject a second page level.' >&2
  exit 1
fi
if app_sql "UPDATE pages SET parent_id = (SELECT id FROM pages WHERE title = 'Zuletzt') WHERE title = 'Regeln'" >"$test_dir/parent-with-subpages.log" 2>&1; then
  echo 'PostgreSQL should keep a page with subpages at the top level.' >&2
  exit 1
fi

preserved=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT a.nickname || ':' || a.status || ':' || count(m.group_id) FROM accounts a JOIN group_memberships m ON m.account_id = a.id JOIN groups g ON g.id = m.group_id WHERE a.nickname = 'BÉNNY' AND g.name IN ('Teilnehmer', 'Redaktion') GROUP BY a.id")
if [[ "$preserved" != 'Bénny:disabled:2' ]]; then
  echo "The upgrade failed to preserve account data or group memberships: $preserved" >&2
  exit 1
fi
grants=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT count(*) FROM group_grants gg JOIN groups g ON g.id = gg.group_id WHERE g.name = 'Redaktion' AND gg.action_key = 'announcements.publish'")
if [[ "$grants" != '1' ]]; then
  echo "The upgrade failed to preserve group grants: $grants" >&2
  exit 1
fi
settings=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT i.party_name || ':' || count(s.token_hash) FROM installation i JOIN sessions s ON s.account_id = i.initial_admin_id GROUP BY i.party_name")
# This installation was set up under the old name, so the default of that time is its stored LAN name.
if [[ "$settings" != 'LANtern:1' ]]; then
  echo "The upgrade failed to preserve the session or set the default LAN name: $settings" >&2
  exit 1
fi
admin_members=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT g.name || ':' || count(gg.action_key) || ':' || (SELECT string_agg(a.nickname, ',' ORDER BY a.nickname) FROM group_memberships m JOIN accounts a ON a.id = m.account_id WHERE m.group_id = g.id) FROM installation i JOIN groups g ON g.id = i.admin_group_id LEFT JOIN group_grants gg ON gg.group_id = g.id GROUP BY g.id")
if [[ "$admin_members" != 'admin:0:Bénny,Orga' ]]; then
  echo "The upgrade failed to take over the admin group with exactly the former admins and no single grants: $admin_members" >&2
  exit 1
fi
admin_column=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT count(*) FROM information_schema.columns WHERE table_name = 'accounts' AND column_name = 'is_admin'")
if [[ "$admin_column" != '0' ]]; then
  echo 'The upgrade left accounts.is_admin as a second source of admin status.' >&2
  exit 1
fi
if "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "DELETE FROM group_memberships m USING installation i WHERE m.account_id = i.initial_admin_id AND m.group_id = i.admin_group_id" >"$test_dir/built-in-admin.log" 2>&1; then
  echo 'PostgreSQL should keep the built-in admin in the admin group.' >&2
  exit 1
fi
if "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "UPDATE installation SET party_name = '   '" >"$test_dir/invalid-name.log" 2>&1; then
  echo 'A blank LAN name should be rejected by PostgreSQL.' >&2
  exit 1
fi

skins=$("${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -Atqc "SELECT count(skin) FROM accounts")
if [[ "$skins" != '0' ]]; then
  echo "The upgrade failed to leave existing accounts without a skin choice: $skins" >&2
  exit 1
fi
if "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" \
  -d "$application_db" -c "UPDATE accounts SET skin = 'Not A Skin'" >"$test_dir/invalid-skin.log" 2>&1; then
  echo 'PostgreSQL should reject a malformed skin id.' >&2
  exit 1
fi

# State after 0.1-19t: accounts, pages and announcements exist; comments start empty and leave them untouched.
announcements_before=$(app_sql "SELECT string_agg(id || ':' || author_id || ':' || title || ':' || coalesce(withdrawn_at::text, '-'), ',' ORDER BY id) FROM announcements")
"${application_flyway[@]}" -target=13 migrate
announcements_after=$(app_sql "SELECT string_agg(id || ':' || author_id || ':' || title || ':' || coalesce(withdrawn_at::text, '-'), ',' ORDER BY id) FROM announcements")
if [[ "$announcements_after" != "$announcements_before" || "$(app_sql 'SELECT count(*) FROM announcement_comments')" != '0' ]]; then
  echo "The comment upgrade failed to keep the announcements: $announcements_before -> $announcements_after" >&2
  exit 1
fi
app_sql "INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Kommentator', 'Kim', 'Beispiel', 'test-hash-6');
  INSERT INTO announcement_comments (announcement_id, author_id, body) SELECT n.id, a.id, 'Dabei' FROM announcements n, accounts a WHERE n.title = 'Neu' AND a.nickname = 'Kommentator'"
if app_sql "INSERT INTO announcement_comments (announcement_id, author_id, body) SELECT n.id, n.author_id, repeat('a', 1001) FROM announcements n WHERE n.title = 'Neu'" >"$test_dir/long-comment.log" 2>&1; then
  echo 'PostgreSQL should reject a comment longer than 1000 characters.' >&2
  exit 1
fi
if app_sql "DELETE FROM accounts WHERE nickname = 'Kommentator'" >"$test_dir/commenting-account.log" 2>&1; then
  echo 'PostgreSQL should keep an account that wrote a comment.' >&2
  exit 1
fi
app_sql "DELETE FROM announcements WHERE title = 'Neu'"
if [[ "$(app_sql 'SELECT count(*) FROM announcement_comments')" != '0' ]]; then
  echo 'Deleting an announcement must remove its comments.' >&2
  exit 1
fi

# State after v0.1: the chat upgrade leaves accounts, groups, rights, pages, announcements and comments untouched
# and adds the system room "Allgemein" on a populated database.
portal_state() {
  app_sql "SELECT concat_ws(' | ',
    (SELECT string_agg(id || ':' || nickname || ':' || status || ':' || password_hash || ':' || coalesce(skin, '-'), ',' ORDER BY id) FROM accounts),
    (SELECT string_agg(id || ':' || name, ',' ORDER BY id) FROM groups),
    (SELECT string_agg(account_id || ':' || group_id, ',' ORDER BY account_id, group_id) FROM group_memberships),
    (SELECT string_agg(group_id || ':' || action_key, ',' ORDER BY group_id, action_key) FROM group_grants),
    (SELECT string_agg(id || ':' || author_id || ':' || title || ':' || position || ':' || coalesce(parent_id::text, '-'), ',' ORDER BY id) FROM pages),
    (SELECT string_agg(id || ':' || author_id || ':' || title || ':' || coalesce(withdrawn_at::text, '-'), ',' ORDER BY id) FROM announcements),
    (SELECT string_agg(id || ':' || announcement_id || ':' || author_id, ',' ORDER BY id) FROM announcement_comments),
    (SELECT row(i.*)::text FROM installation i))"
}
app_sql "INSERT INTO announcement_comments (announcement_id, author_id, body) SELECT n.id, a.id, 'Bin dabei' FROM announcements n, accounts a WHERE n.title = 'Pizza bis 19 Uhr' AND a.nickname = 'Kommentator'"
portal_before=$(portal_state)
"${application_flyway[@]}" -target=15 migrate
portal_after=$(portal_state)
if [[ "$portal_after" != "$portal_before" ]]; then
  echo "The chat upgrade changed portal data: $portal_before -> $portal_after" >&2
  exit 1
fi
if [[ "$(app_sql "SELECT string_agg(name || ':' || is_system, ',') FROM chat_rooms")" != 'Allgemein:true' ]]; then
  echo 'The chat upgrade must create exactly the system room "Allgemein".' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT (SELECT count(*) FROM chat_room_grants) + (SELECT count(*) FROM direct_conversations) + (SELECT count(*) FROM chat_messages) + (SELECT count(*) FROM chat_favorites)")" != '0' ]]; then
  echo 'The chat upgrade must start without grants, conversations, messages or favorites.' >&2
  exit 1
fi

# State after v0.2: a room with grants, a moderated and a regular room message, a direct conversation and favorites.
# The file storage upgrade leaves portal and chat data untouched and starts without categories, files or uploads.
app_sql "INSERT INTO chat_rooms (name) VALUES ('Orga-Infos');
  INSERT INTO chat_room_grants (room_id, group_id, access) SELECT r.id, g.id, CASE g.name WHEN 'Redaktion' THEN 'write' ELSE 'read' END
    FROM chat_rooms r, groups g WHERE r.name = 'Orga-Infos' AND g.name IN ('Redaktion', 'Teilnehmer');
  INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
    SELECT a.id, r.id, '00000000-0000-4000-8000-000000000001', 'Hallo' FROM accounts a, chat_rooms r WHERE a.nickname = 'Orga' AND r.is_system;
  INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, removed_at)
    SELECT a.id, r.id, '00000000-0000-4000-8000-000000000002', NULL, '2026-11-20 20:00:00+00' FROM accounts a, chat_rooms r WHERE a.nickname = 'Kommentator' AND r.name = 'Orga-Infos';
  BEGIN;
  INSERT INTO direct_conversations (first_account_id, second_account_id)
    SELECT LEAST(a.id, b.id), GREATEST(a.id, b.id) FROM accounts a, accounts b WHERE a.nickname = 'Orga' AND b.nickname = 'Kommentator';
  INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
    SELECT a.id, c.id, '00000000-0000-4000-8000-000000000003', 'Hi' FROM accounts a, direct_conversations c WHERE a.nickname = 'Kommentator';
  COMMIT;
  INSERT INTO chat_favorites (account_id, room_id) SELECT a.id, r.id FROM accounts a, chat_rooms r WHERE a.nickname = 'Orga' AND r.name = 'Orga-Infos';
  INSERT INTO chat_favorites (account_id, conversation_id) SELECT a.id, c.id FROM accounts a, direct_conversations c WHERE a.nickname = 'Kommentator'"
chat_state() {
  app_sql "SELECT concat_ws(' | ',
    (SELECT string_agg(id || ':' || name || ':' || is_system || ':' || created_at, ',' ORDER BY id) FROM chat_rooms),
    (SELECT string_agg(room_id || ':' || group_id || ':' || access, ',' ORDER BY room_id, group_id) FROM chat_room_grants),
    (SELECT string_agg(id || ':' || first_account_id || ':' || second_account_id, ',' ORDER BY id) FROM direct_conversations),
    (SELECT string_agg(id || ':' || sender_id || ':' || coalesce(room_id::text, '-') || ':' || coalesce(conversation_id::text, '-')
      || ':' || client_message_id || ':' || coalesce(body, '-') || ':' || coalesce(removed_at::text, '-'), ',' ORDER BY id) FROM chat_messages),
    (SELECT string_agg(account_id || ':' || coalesce(room_id::text, '-') || ':' || coalesce(conversation_id::text, '-'), ',' ORDER BY id) FROM chat_favorites))"
}
portal_before=$(portal_state)
chat_before=$(chat_state)
if [[ "$(app_sql "SELECT (SELECT count(*) FROM chat_room_grants) || '/' || (SELECT count(*) FROM chat_messages) || '/' || (SELECT count(*) FROM chat_favorites)")" != '2/3/2' ]]; then
  echo 'The v0.2 test state was not fully inserted.' >&2
  exit 1
fi
"${application_flyway[@]}" -target=16 migrate
portal_after=$(portal_state)
chat_after=$(chat_state)
if [[ "$portal_after" != "$portal_before" || "$chat_after" != "$chat_before" ]]; then
  echo "The file storage upgrade changed portal or chat data: $portal_before | $chat_before -> $portal_after | $chat_after" >&2
  exit 1
fi
if [[ "$(app_sql "SELECT (SELECT count(*) FROM file_categories) + (SELECT count(*) FROM file_category_grants) + (SELECT count(*) FROM files) + (SELECT count(*) FROM upload_sessions)")" != '0' ]]; then
  echo 'The file storage upgrade must start without categories, grants, files or upload sessions.' >&2
  exit 1
fi

# State after V016: a finished file. Files from before the upload id keep NULL and stay unchanged.
app_sql "INSERT INTO file_categories (name) VALUES ('Patches');
  INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
    SELECT c.id, 'patch.zip', '00000000-0000-4000-8000-000000000016', 1024, 'application/zip', decode(repeat('16', 32), 'hex'), a.id
    FROM file_categories c, accounts a WHERE a.nickname = 'Orga'"
files_before=$(app_sql "SELECT string_agg(id || ':' || name || ':' || storage_key || ':' || size_bytes || ':' || encode(sha256, 'hex'), ',') FROM files")
"${application_flyway[@]}" -target=17 migrate
if [[ "$(app_sql "SELECT string_agg(id || ':' || name || ':' || storage_key || ':' || size_bytes || ':' || encode(sha256, 'hex'), ',') FROM files")" != "$files_before" \
  || "$(app_sql "SELECT count(*) FROM files WHERE upload_id IS NULL")" != '1' ]]; then
  echo 'The upload id upgrade changed existing files or gave them an upload id.' >&2
  exit 1
fi

# State after v0.3: accounts, an active and a withdrawn announcement, room and direct messages and a file exist.
# The read state upgrade leaves all of them untouched; every existing account starts without a backlog, so its
# baseline lies after all existing messages and announcements, and no read state or read mark exists yet.
app_sql "INSERT INTO announcements (author_id, title, body, withdrawn_at) SELECT initial_admin_id, 'Turnier', 'Start 20 Uhr', '2026-11-30 18:00:00+00' FROM installation"
file_state() {
  app_sql "SELECT string_agg(id || ':' || category_id || ':' || name || ':' || storage_key || ':' || coalesce(upload_id::text, '-'), ',' ORDER BY id) FROM files"
}
portal_before=$(portal_state)
chat_before=$(chat_state)
files_before=$(file_state)
"${application_flyway[@]}" -target=20 migrate
if [[ "$(portal_state)" != "$portal_before" || "$(chat_state)" != "$chat_before" || "$(file_state)" != "$files_before" ]]; then
  echo 'The read state upgrade changed portal, chat or file data.' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT count(DISTINCT read_baseline_at) || ':' || count(*) FILTER (WHERE read_baseline_at IS NULL)
    || ':' || bool_and(read_baseline_at >= (SELECT max(created_at) FROM chat_messages))
    || ':' || bool_and(read_baseline_at >= (SELECT max(created_at) FROM announcements)) FROM accounts")" != '1:0:true:true' ]]; then
  echo 'Every existing account must get one baseline after all existing messages and announcements.' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT (SELECT count(*) FROM chat_read_states) + (SELECT count(*) FROM announcement_reads)")" != '0' ]]; then
  echo 'The read state upgrade must start without read states or read marks.' >&2
  exit 1
fi
if [[ "$(app_sql "WITH created AS (INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Neuling', 'Nele', 'Neu', 'test-hash-7') RETURNING read_baseline_at)
  SELECT read_baseline_at > (SELECT max(read_baseline_at) FROM accounts) FROM created")" != 't' ]]; then
  echo 'A new account must get a baseline of its own, later than the upgrade.' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT bool_and(notification_sound) || ':' || (count(*) > 1) FROM accounts")" != 'true:true' ]]; then
  echo 'Existing and new accounts must hear notifications.' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT (SELECT count(*) > 0 AND bool_and(m.joined_at = a.read_baseline_at)
      FROM group_memberships m JOIN accounts a ON a.id = m.account_id) || ':' || (SELECT count(*) > 0 AND bool_and(g.granted_at = r.created_at)
      FROM chat_room_grants g JOIN chat_rooms r ON r.id = g.room_id)")" != 'true:true' ]]; then
  echo 'Existing memberships and room grants must be dated so that no unread counter changes.' >&2
  exit 1
fi

# The download limits upgrade keeps accounts, files and the party name and gives the existing installation the
# default limits. Values outside the allowed ranges are rejected.
party_before=$(app_sql 'SELECT party_name FROM installation')
files_before=$(file_state)
"${application_flyway[@]}" -target=21 migrate
if [[ "$(app_sql 'SELECT party_name FROM installation')" != "$party_before" || "$(file_state)" != "$files_before" ]]; then
  echo 'The download limits upgrade changed existing data.' >&2
  exit 1
fi
if [[ "$(app_sql "SELECT download_bandwidth_mb || ':' || download_max_per_account || ':' || download_free_below_mb FROM installation")" != '80:2:50' ]]; then
  echo 'The existing installation must get the default download limits.' >&2
  exit 1
fi
for invalid in 'download_bandwidth_mb = 0' 'download_max_per_account = 0' 'download_free_below_mb = -1'; do
  if app_sql "UPDATE installation SET $invalid" >/dev/null 2>&1; then
    echo "The database accepted: $invalid" >&2
    exit 1
  fi
done

# The seat upgrade keeps all accounts, which start without a seat. A seat has 1 to 20 characters without
# surrounding spaces, and several accounts may name the same one.
account_state() {
  app_sql "SELECT string_agg(id || ':' || nickname || ':' || first_name || ':' || last_name || ':' || status, ',' ORDER BY id) FROM accounts"
}
accounts_before=$(account_state)
"${application_flyway[@]}" -target=22 migrate
if [[ "$(account_state)" != "$accounts_before" || "$(app_sql 'SELECT count(*) FROM accounts WHERE seat IS NOT NULL')" != '0' ]]; then
  echo 'The seat upgrade changed existing accounts or gave them a seat.' >&2
  exit 1
fi
for invalid in "''" "' '" "' B12'" "'B12 '" "repeat('x', 21)"; do
  if app_sql "UPDATE accounts SET seat = $invalid" >/dev/null 2>&1; then
    echo "The database accepted the seat: $invalid" >&2
    exit 1
  fi
done
app_sql "UPDATE accounts SET seat = repeat('x', 20)"

# The group colour upgrade keeps all groups; they start neutral except the admin group, which starts red.
group_state() {
  app_sql "SELECT string_agg(id || ':' || name, ',' ORDER BY id) FROM groups"
}
groups_before=$(group_state)
"${application_flyway[@]}" -target=35 migrate
if [[ "$(group_state)" != "$groups_before" ]]; then
  echo 'The group colour upgrade changed existing groups.' >&2
  exit 1
fi
wrong_colors=$(app_sql "SELECT count(*) FROM groups g CROSS JOIN installation i WHERE g.color <> CASE WHEN g.id = i.admin_group_id THEN 'red' ELSE 'neutral' END")
if [[ "$wrong_colors" != '0' ]]; then
  echo 'After the group colour upgrade the admin group must be red and every other group neutral.' >&2
  exit 1
fi
for invalid in "'black'" "'Red'" "''" 'NULL'; do
  if app_sql "UPDATE groups SET color = $invalid" >/dev/null 2>&1; then
    echo "The database accepted the group colour: $invalid" >&2
    exit 1
  fi
done

# The upgrade of the existing installation leaves every feature switched on; stored keys are well-formed.
if [[ "$(app_sql 'SELECT disabled_features FROM installation')" != '{}' ]]; then
  echo 'The existing installation must keep every feature switched on.' >&2
  exit 1
fi
for invalid in 'NULL' "ARRAY[NULL]::text[]" "ARRAY['']" "ARRAY['Chat']" "ARRAY['chat,files', ' ']"; do
  if app_sql "UPDATE installation SET disabled_features = $invalid" >/dev/null 2>&1; then
    echo "The database accepted the switched-off features: $invalid" >&2
    exit 1
  fi
done
app_sql "UPDATE installation SET disabled_features = ARRAY['chat', 'files']"

# Existing accounts have no language of their own; only the two supported ones can be stored.
if [[ "$(app_sql 'SELECT count(*) FROM accounts WHERE language IS NOT NULL')" != '0' ]]; then
  echo 'Existing accounts must not get a language by the upgrade.' >&2
  exit 1
fi
for invalid in "'fr'" "'DE'" "''"; do
  if app_sql "UPDATE accounts SET language = $invalid" >/dev/null 2>&1; then
    echo "The database accepted the language: $invalid" >&2
    exit 1
  fi
done
app_sql "UPDATE accounts SET language = 'en'"
app_sql 'UPDATE accounts SET language = NULL'

# The default names: the admin group always carries the mark, the participant group only while it still has the name
# the application gave it. A copy of the database stands for the installation where an admin renamed that group.
renamed_db=leetnet_schema_test_renamed
"${compose[@]}" exec -T db createdb -U "$LEETNET_DB_USER" -T "$application_db" "$renamed_db"
"${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" -d "$renamed_db" \
  -c "UPDATE groups SET name = 'Stammcrew' WHERE id = (SELECT participant_group_id FROM installation)"
renamed_flyway=("${compose[@]}" run --rm -e "FLYWAY_URL=jdbc:postgresql://db:5432/$renamed_db" flyway)
groups_named_before=$(group_state)
"${application_flyway[@]}" migrate
"${application_flyway[@]}" validate
"${renamed_flyway[@]}" migrate
"${renamed_flyway[@]}" validate
if [[ "$(group_state)" != "$groups_named_before" ]]; then
  echo 'The default name upgrade changed existing groups.' >&2
  exit 1
fi
default_name_state() {
  "${compose[@]}" exec -T db psql -X -v ON_ERROR_STOP=1 -U "$LEETNET_DB_USER" -d "$1" -Atqc \
    "SELECT string_agg(g.name || ':' || g.default_name, ',' ORDER BY g.id) FROM groups g"
}
unchanged=$(default_name_state "$application_db")
if [[ "$unchanged" != *'Teilnehmer:true'* || "$unchanged" != *'admin:true'* || "$unchanged" != *'Redaktion:false'* ]]; then
  echo "The unchanged default groups must carry the mark and other groups must not: $unchanged" >&2
  exit 1
fi
renamed=$(default_name_state "$renamed_db")
if [[ "$renamed" == *'Stammcrew:true'* || "$renamed" != *'Stammcrew:false'* || "$renamed" != *'admin:true'* ]]; then
  echo "A renamed participant group must lose the mark and the admin group must keep it: $renamed" >&2
  exit 1
fi

# The rename changes only the default for new installations; a stored LAN name stays.
party_default=$(app_sql "SELECT column_default FROM information_schema.columns WHERE table_name = 'installation' AND column_name = 'party_name'")
if [[ "$(app_sql 'SELECT party_name FROM installation')" != 'LANtern' || "$party_default" != "'Leetnet'::text" ]]; then
  echo "The rename upgrade must keep the stored LAN name and set the new default: $(app_sql 'SELECT party_name FROM installation') / $party_default" >&2
  exit 1
fi

# Page images: none after the upgrade. A row needs one of the four types and a plausible size, and goes with its page.
if [[ "$(app_sql 'SELECT count(*) FROM page_images')" != '0' ]]; then
  echo 'The page image upgrade must start without images.' >&2
  exit 1
fi
app_sql "INSERT INTO pages (author_id, title, body) SELECT initial_admin_id, 'Bilderseite', 'Text' FROM installation"
page_image() {
  app_sql "INSERT INTO page_images (page_id, uploader_id, name, storage_key, mime_type, size_bytes, width, height)
    SELECT p.id, p.author_id, 'bild.png', gen_random_uuid(), $1, $2, $3, 20 FROM pages p WHERE p.title = 'Bilderseite'"
}
for invalid in "'image/svg+xml' 100 40" "'image/png' 0 40" "'image/png' 10485761 40" "'image/png' 100 0"; do
  read -r type size width <<< "$invalid"
  if page_image "$type" "$size" "$width" >/dev/null 2>&1; then
    echo "The database accepted the page image: $invalid" >&2
    exit 1
  fi
done
page_image "'image/png'" 10485760 40
app_sql "DELETE FROM pages WHERE title = 'Bilderseite'"
if [[ "$(app_sql 'SELECT count(*) FROM page_images')" != '0' ]]; then
  echo 'Deleting a page must delete its images.' >&2
  exit 1
fi

# Page versions: pages from before start at version 1 without a known editor.
if [[ "$(app_sql "SELECT count(*) FROM pages WHERE version <> 1 OR updated_by IS NOT NULL")" != '0' ]]; then
  echo 'Existing pages must start at version 1 without an editor.' >&2
  exit 1
fi
if app_sql "UPDATE pages SET version = 0" >/dev/null 2>&1; then
  echo 'The database accepted the page version 0.' >&2
  exit 1
fi

# Programme and announcement versions (V048): existing entries start at version 1 without a known editor.
for table in announcements schedule_items; do
  if [[ "$(app_sql "SELECT count(*) FROM $table WHERE version <> 1 OR updated_by IS NOT NULL")" != '0' ]]; then
    echo "Existing rows of $table must start at version 1 without an editor." >&2
    exit 1
  fi
done

# Versions of the tournament forms and the projector settings (V049): existing rows start at version 1.
if [[ "$(app_sql "SELECT count(*) FROM tournaments WHERE version <> 1 OR round_times_version <> 1 OR edited_at IS NOT NULL")" != '0' ]] \
  || [[ "$(app_sql "SELECT count(*) FROM installation WHERE screen_version <> 1 OR screen_edited_at IS NOT NULL")" != '0' ]]; then
  echo 'Existing tournaments and the projector settings must start at version 1 without an editor.' >&2
  exit 1
fi

# The log of administrative actions (V050) starts empty. A deleted actor leaves the name behind.
if [[ "$(app_sql 'SELECT count(*) FROM admin_events')" != '0' ]]; then
  echo 'The log of administrative actions must start empty.' >&2
  exit 1
fi
admin_event() {
  app_sql "INSERT INTO admin_events (actor_id, actor_name, action, target_kind, summary, details) VALUES ($1)"
}
for invalid in "1, NULL, 'group.created', 'group', 'Text', '{}'" "NULL, NULL, 'Group created', 'group', 'Text', '{}'" \
  "NULL, NULL, 'group.created', 'group', '', '{}'" "NULL, NULL, 'group.created', 'group', 'Text', '[]'" \
  "NULL, NULL, 'group.created', 'group', 'Text', jsonb_build_object('text', repeat('a', 2000))"; do
  if admin_event "$invalid" >/dev/null 2>&1; then
    echo "The database accepted the log entry: $invalid" >&2
    exit 1
  fi
done
app_sql "INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Protokollant', 'Pro', 'Tokoll', 'x')"
admin_event "(SELECT id FROM accounts WHERE nickname = 'Protokollant'), 'Protokollant', 'group.created', 'group', 'Text', '{}'"
app_sql "DELETE FROM accounts WHERE nickname = 'Protokollant'"
if [[ "$(app_sql 'SELECT actor_id IS NULL, actor_name FROM admin_events')" != 't|Protokollant' ]]; then
  echo 'A log entry must outlive its actor under the stored name.' >&2
  exit 1
fi

echo 'All migration checks passed.'
