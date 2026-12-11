// Runs the unread query inside the test process against a copy of the migrated test database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listMessages } from '../../src/server/chat/messages';
import { getDatabasePool } from '../../src/server/database';
import { markAnnouncementRead, markChatReadUpTo } from '../../src/server/read-state';
import { loadFirstUnread, loadUnread } from '../../src/server/unread';
import { unreadLabel } from '../../src/domain/unread';
import { copiedDatabase } from '../fixtures/web-app';

test('Ungelesenes entsteht je Konto aus Inhalten, aktuellen Rechten und Lesestand.', async (t) => {
  const { installation: { sql }, database, drop } = await copiedDatabase('Admin-Test-123');
  Object.assign(process.env, database);
  const pool = getDatabasePool();
  t.after(async () => {
    await pool.end();
    await drop();
  });

  // The accounts' baseline lies an hour back, so everything stored below counts from their point of view.
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash, read_baseline_at)
      SELECT name, name, 'Test', 'test-hash', CURRENT_TIMESTAMP - INTERVAL '1 hour' FROM unnest(ARRAY['Anna', 'Ben', 'Cleo']) AS name;
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id, joined_at)
      SELECT a.id, g.id, a.read_baseline_at FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access, granted_at)
      SELECT r.id, g.id, 'read', CURRENT_TIMESTAMP - INTERVAL '1 hour'
      FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo] = [await accountId('Anna'), await accountId('Ben'), await accountId('Cleo')];
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const internal = await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-intern'");

  const outsider = (id: string) => ({ id, active: true, groups: [] });
  const member = { id: anna, active: true, groups: [{ id: orga, isAdminGroup: false, grantedActions: [] }] };

  const conversation = await sql(`BEGIN;
    INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (LEAST(${anna}, ${ben}), GREATEST(${anna}, ${ben}));
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT ${ben}, id, gen_random_uuid(), 'Hallo', CURRENT_TIMESTAMP - INTERVAL '30 minutes' FROM direct_conversations;
    COMMIT;
    SELECT id FROM direct_conversations`);
  const message = (column: 'room_id' | 'conversation_id', chat: string, sender: string, minutesAgo: number) =>
    sql(`INSERT INTO chat_messages (sender_id, ${column}, client_message_id, body, created_at)
      VALUES (${sender}, ${chat}, gen_random_uuid(), 'Nachricht', CURRENT_TIMESTAMP - INTERVAL '${minutesAgo} minutes') RETURNING id`);
  const second = await message('conversation_id', conversation, ben, 29);
  await message('conversation_id', conversation, anna, 28);
  // Before the baseline: never new.
  await message('room_id', internal, ben, 90);
  await message('room_id', internal, ben, 20);
  const moderated = await message('room_id', internal, ben, 19);
  await message('room_id', general, ben, 18);
  const announcement = (title: string, minutesAgo: number) => sql(`INSERT INTO announcements (author_id, title, body, created_at)
    VALUES (${ben}, '${title}', 'Text', CURRENT_TIMESTAMP - INTERVAL '${minutesAgo} minutes') RETURNING id`);
  await announcement('Alt', 90);
  const pizza = await announcement('Pizza', 10);

  const sorted = async (actor: Parameters<typeof loadUnread>[0]) => {
    const { chats, announcements } = await loadUnread(actor);
    return { chats: chats.map(({ kind, id, count }) => `${kind}:${id}=${count}`).sort(), announcements };
  };

  await t.test('Jedes Konto sieht nur sein Ungelesenes.', async () => {
    assert.deepEqual(await sorted(member), {
      chats: [`direct:${conversation}=2`, `room:${general}=1`, `room:${internal}=2`], announcements: [pizza],
    });
    // Ben wrote everything but the one reply, and the announcement.
    assert.deepEqual(await sorted(outsider(ben)), { chats: [`direct:${conversation}=1`], announcements: [] });
    assert.deepEqual(await sorted(outsider(cleo)), { chats: [`room:${general}=1`], announcements: [pizza] });
  });

  await t.test('Entfernte Nachrichten und entzogene Räume verschwinden.', async () => {
    await sql(`UPDATE chat_messages SET body = NULL, removed_at = CURRENT_TIMESTAMP WHERE id = ${moderated}`);
    assert.ok((await sorted(member)).chats.includes(`room:${internal}=1`));
    // Anna without the group: the room and its unread messages are gone.
    assert.deepEqual((await sorted(outsider(anna))).chats, [`direct:${conversation}=2`, `room:${general}=1`]);
  });

  await t.test('Der Lesestand und gelesene Ankündigungen zählen je Konto.', async () => {
    await markChatReadUpTo(member, second);
    await markAnnouncementRead(member, pizza);
    assert.deepEqual(await sorted(member), { chats: [`room:${general}=1`, `room:${internal}=1`], announcements: [] });
    assert.deepEqual((await sorted(outsider(cleo))).announcements, [pizza]);
  });

  await t.test('Zurückgenommene Ankündigungen verschwinden; erneut veröffentlichte zählen einmal und bleiben gelesen.', async () => {
    await sql(`UPDATE announcements SET withdrawn_at = CURRENT_TIMESTAMP WHERE id = ${pizza}`);
    assert.deepEqual((await sorted(outsider(cleo))).announcements, []);
    await sql(`UPDATE announcements SET withdrawn_at = NULL WHERE id = ${pizza}`);
    assert.deepEqual((await sorted(outsider(cleo))).announcements, [pizza]);
    assert.deepEqual((await sorted(member)).announcements, []);
  });

  await t.test('Ein großer Rückstand wird in der Datenbank gezählt, höchstens bis 100.', async () => {
    // Thousands of received messages, and between them what never counts: own and removed ones, those up to the
    // baseline, and a room Cleo has no access to.
    await sql(`
      INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
        SELECT ${ben}, ${general}, gen_random_uuid(), 'Rückstand', CURRENT_TIMESTAMP - INTERVAL '10 minutes' + n * INTERVAL '1 millisecond'
        FROM generate_series(1, 5000) AS n;
      INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
        SELECT ${ben}, ${internal}, gen_random_uuid(), 'Fremd' FROM generate_series(1, 200)`);

    // Every result the use case reads, so no message rows reach the application.
    const results: { columns: string[]; rows: number }[] = [];
    const query = pool.query;
    pool.query = (async (...args: unknown[]) => {
      const result = await Reflect.apply(query, pool, args) as { fields: { name: string }[]; rows: unknown[] };
      results.push({ columns: result.fields.map((field) => field.name), rows: result.rows.length });
      return result;
    }) as unknown as typeof pool.query;
    try {
      const { chats } = await loadUnread(outsider(cleo));
      assert.deepEqual(chats, [{ kind: 'room', id: general, count: 100 }]);
      assert.equal(unreadLabel(chats[0]!.count), '99+');
    } finally {
      pool.query = query;
    }
    assert.ok(results.length > 0);
    for (const { columns, rows } of results) {
      assert.ok(rows <= 10, `${columns.join(', ')}: ${rows} rows`);
      assert.ok(!columns.includes('senderId') && !columns.includes('body'), columns.join(', '));
    }

    // Exactly below the cap: 99 newer messages, one own and one removed among them.
    await sql(`
      INSERT INTO chat_read_states (account_id, room_id, last_read_created_at, last_read_message_id)
        SELECT ${cleo}, ${general}, created_at, id FROM chat_messages WHERE room_id = ${general} ORDER BY created_at DESC, id DESC LIMIT 1;
      INSERT INTO chat_messages (sender_id, room_id, client_message_id, body)
        SELECT CASE WHEN n = 1 THEN ${cleo} ELSE ${ben} END, ${general}, gen_random_uuid(), 'Neu ' || n
        FROM generate_series(1, 101) AS n;
      UPDATE chat_messages SET body = NULL, removed_at = CURRENT_TIMESTAMP WHERE room_id = ${general} AND body = 'Neu 2'`);
    assert.deepEqual((await loadUnread(outsider(cleo))).chats, [{ kind: 'room', id: general, count: 99 }]);
  });

  await t.test('Die Leseposition gilt bei gleicher Zeit nach der ID, und ein deaktiviertes Konto zählt nichts.', async () => {
    await sql(`
      DELETE FROM chat_read_states WHERE account_id = ${cleo};
      DELETE FROM chat_messages WHERE room_id = ${general};
      INSERT INTO chat_messages (sender_id, room_id, client_message_id, body, created_at)
        SELECT ${ben}, ${general}, gen_random_uuid(), 'Gleichzeitig', CURRENT_TIMESTAMP - INTERVAL '5 minutes'
        FROM generate_series(1, 3);
      INSERT INTO chat_read_states (account_id, room_id, last_read_created_at, last_read_message_id)
        SELECT ${cleo}, ${general}, created_at, id FROM chat_messages WHERE room_id = ${general} ORDER BY id LIMIT 1`);
    assert.deepEqual((await loadUnread(outsider(cleo))).chats, [{ kind: 'room', id: general, count: 2 }]);
    assert.deepEqual(await loadUnread({ ...outsider(cleo), active: false }), { chats: [], announcements: [] });
  });

  await t.test('Die erste ungelesene Nachricht liegt unter den neuesten; eigene und entfernte beginnen nichts.', async () => {
    await sql(`DELETE FROM chat_read_states WHERE account_id = ${cleo}; DELETE FROM chat_messages WHERE room_id = ${general}`);
    const ids: string[] = [];
    // The second is Cleo's own, the third gets removed.
    for (const [index, sender] of [ben, cleo, ben, ben, ben, ben].entries()) {
      ids.push(await message('room_id', general, sender, 6 - index));
    }
    await sql(`UPDATE chat_messages SET body = NULL, removed_at = CURRENT_TIMESTAMP WHERE id = ${ids[2]}`);
    const chat = { kind: 'room', id: general, access: 'write', since: null } as const;
    const readUpToMessage = (index: number) => sql(`
      DELETE FROM chat_read_states WHERE account_id = ${cleo};
      INSERT INTO chat_read_states (account_id, room_id, last_read_created_at, last_read_message_id)
        SELECT ${cleo}, room_id, created_at, id FROM chat_messages WHERE id = ${ids[index]}`);
    const first = (limit = 10) => loadFirstUnread(outsider(cleo), chat, limit);

    assert.deepEqual(await first(), { id: ids[0], fromHere: 6 });
    assert.deepEqual(await first(2), { id: ids[4], fromHere: 2 });
    await readUpToMessage(0);
    assert.deepEqual(await first(), { id: ids[3], fromHere: 3 });
    await readUpToMessage(5);
    assert.equal(await first(), null);
  });

  await t.test('Eine inzwischen entzogene Gruppe aus der Sitzung macht keinen Verlauf ungelesen.', async () => {
    // Cleo's session still names the admin group, which the account does not belong to any more.
    const adminGroup = await sql('SELECT admin_group_id FROM installation');
    const stale = { id: cleo, active: true, groups: [{ id: adminGroup, isAdminGroup: true, grantedActions: [] }] };
    await message('room_id', internal, ben, 1);

    assert.ok((await loadUnread(stale)).chats.every((chat) => chat.id !== internal || chat.kind !== 'room'));
    const history = await listMessages(stale, { kind: 'room', id: internal }, null);
    assert.ok(typeof history !== 'string' && !('firstUnreadId' in history));
  });
});
