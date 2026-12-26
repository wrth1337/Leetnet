// Runs the read state use cases inside the test process against a copy of the migrated test database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setAnnouncementWithdrawn } from '../../src/server/announcements';
import { getDatabasePool } from '../../src/server/database';
import { createParticipant, deleteParticipant } from '../../src/server/participants';
import { markAnnouncementRead, markChatReadUpTo } from '../../src/server/read-state';
import { copiedDatabase } from '../fixtures/web-app';

// SQLSTATE codes PostgreSQL reports for the read state constraints.
const unique = { code: '23505' };
const check = { code: '23514' };

const clientId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('The read state is saved per account, moves only forwards and respects chat permissions.', async (t) => {
  const { installation: { sql }, database, drop } = await copiedDatabase('Admin-Test-123');
  Object.assign(process.env, database);
  const pool = getDatabasePool();
  t.after(async () => {
    await pool.end();
    await drop();
  });

  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', 'test-hash'), ('Ben', 'Ben', 'Berg', 'test-hash'), ('Cleo', 'Cleo', 'Claus', 'test-hash');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Ben') AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Orga-intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Orga-intern' AND g.name = 'Orga';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo] = [await accountId('Anna'), await accountId('Ben'), await accountId('Cleo')];
  const adminId = await sql('SELECT initial_admin_id FROM installation');
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const adminGroup = await sql('SELECT admin_group_id FROM installation');
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const internal = await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-intern'");

  const member = (id: string) => ({ id, active: true, groups: [{ id: orga, isAdminGroup: false, joinedAt: '2026-01-01T00:00:00.000000Z', grantedActions: [] }] });
  const outsider = { id: cleo, active: true, groups: [] };
  const admin = { id: adminId, active: true, groups: [{ id: adminGroup, isAdminGroup: true, joinedAt: '2026-01-01T00:00:00.000000Z', grantedActions: [] }] };

  // Messages one minute apart, all in the past, so the sort key (created_at, id) is clear.
  let n = 0;
  type Chat = { column: 'room_id' | 'conversation_id'; id: string };
  const message = async ({ column, id }: Chat, sender: string, minutesAgo: number) => {
    n += 1;
    return sql(`INSERT INTO chat_messages (sender_id, ${column}, client_message_id, body, created_at)
      VALUES (${sender}, ${id}, '${clientId(n)}', 'Nachricht ${n}', CURRENT_TIMESTAMP - INTERVAL '${minutesAgo} minutes')
      RETURNING id`);
  };
  const inRoom = (id: string): Chat => ({ column: 'room_id', id });
  const conversation = await sql(`BEGIN;
    INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (LEAST(${anna}, ${ben}), GREATEST(${anna}, ${ben}));
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
      SELECT ${anna}, id, '${clientId(100)}', 'Hallo', CURRENT_TIMESTAMP - INTERVAL '10 minutes' FROM direct_conversations;
    COMMIT;
    SELECT id FROM direct_conversations`);
  const inConversation: Chat = { column: 'conversation_id', id: conversation };
  const d1 = await sql(`SELECT id FROM chat_messages WHERE client_message_id = '${clientId(100)}'`);
  const d2 = await message(inConversation, ben, 9);
  const d3 = await message(inConversation, anna, 8);
  const d4 = await message(inConversation, ben, 7);
  const r1 = await message(inRoom(internal), ben, 6);
  const r2 = await message(inRoom(internal), anna, 5);
  const g1 = await message(inRoom(general), ben, 4);

  // The messages of one chat after the account's stored position, in chat order.
  const after = (account: string, column: 'room_id' | 'conversation_id', chat: string) => sql(`
    SELECT coalesce(string_agg(m.id::text, ',' ORDER BY m.created_at, m.id), '-') FROM chat_messages m
    LEFT JOIN chat_read_states s ON s.account_id = ${account} AND s.${column} = m.${column}
    WHERE m.${column} = ${chat}
      AND (s.account_id IS NULL OR (m.created_at, m.id) > (s.last_read_created_at, s.last_read_message_id))`);
  const position = (account: string, column: 'room_id' | 'conversation_id', chat: string) =>
    sql(`SELECT coalesce((SELECT last_read_message_id::text FROM chat_read_states WHERE account_id = ${account} AND ${column} = ${chat}), '-')`);

  // The chat as the reader's browser names it, and where the read position moved to.
  const read = async (actor: Parameters<typeof markChatReadUpTo>[0], messageId: string) => {
    const result = await markChatReadUpTo(actor, messageId);
    if (result === 'not-found') return result;
    const { target, movedTo } = result;
    return [target.kind === 'room' ? `room:${target.id}` : `direct:${target.accountId}`, movedTo?.id ?? null];
  };

  await t.test('Two accounts have different read states in the same conversation and room.', async () => {
    assert.deepEqual(await read(member(anna), d2), [`direct:${ben}`, d2]);
    assert.deepEqual(await read(member(ben), d3), [`direct:${anna}`, d3]);
    assert.deepEqual(await read(member(anna), r1), [`room:${internal}`, r1]);
    assert.equal(await after(anna, 'conversation_id', conversation), `${d3},${d4}`);
    assert.equal(await after(ben, 'conversation_id', conversation), d4);
    assert.equal(await after(anna, 'room_id', internal), r2);
    assert.equal(await after(ben, 'room_id', internal), `${r1},${r2}`);
    assert.equal(await position(ben, 'room_id', internal), '-');
  });

  await t.test('A late update with an older message does not set the read state back.', async () => {
    assert.deepEqual(await read(member(anna), d4), [`direct:${ben}`, d4]);
    assert.deepEqual(await read(member(anna), d1), [`direct:${ben}`, null]);
    // Reading the same message again moves nothing either.
    assert.deepEqual(await read(member(anna), d4), [`direct:${ben}`, null]);
    assert.equal(await position(anna, 'conversation_id', conversation), d4);
    assert.equal(await after(anna, 'conversation_id', conversation), '-');
    // Older means earlier in chat order, not a smaller id: this message was stored last but dates before d4.
    const late = await message(inConversation, anna, 7.5);
    assert.ok(BigInt(late) > BigInt(d4));
    assert.deepEqual(await read(member(ben), d4), [`direct:${anna}`, d4]);
    assert.deepEqual(await read(member(ben), late), [`direct:${anna}`, null]);
    assert.equal(await position(ben, 'conversation_id', conversation), d4);
  });

  await t.test('Simultaneous updates from several tabs end at the newest state.', async () => {
    for (let round = 0; round < 10; round += 1) {
      await sql(`DELETE FROM chat_read_states WHERE account_id = ${ben} AND conversation_id = ${conversation}`);
      const order = round % 2 === 0 ? [d4, d1, d3, d2] : [d1, d2, d3, d4];
      const results = await Promise.all(order.map((id) => markChatReadUpTo(member(ben), id)));
      for (const result of results) assert.deepEqual(typeof result === 'object' && result.target, { kind: 'direct', accountId: anna });
      assert.equal(await position(ben, 'conversation_id', conversation), d4, `round ${round}`);
    }
  });

  await t.test('Without read permission or a valid message no read state is saved.', async () => {
    // A message of a chat the account cannot read looks like an unknown one, so a guessed id reveals nothing.
    assert.equal(await markChatReadUpTo(outsider, d1), 'not-found');
    assert.equal(await markChatReadUpTo(outsider, r1), 'not-found');
    // Admin status grants nothing in a direct conversation.
    assert.equal(await markChatReadUpTo(admin, d1), 'not-found');
    assert.equal(await markChatReadUpTo({ ...member(anna), active: false }, d1), 'not-found');
    for (const id of ['999999999', 'abc', '0', null, 7]) assert.equal(await markChatReadUpTo(member(anna), id), 'not-found');
    assert.equal(await sql(`SELECT count(*) FROM chat_read_states WHERE account_id IN (${cleo}, ${adminId})`), '0');
    // The system room is open to every active account.
    assert.deepEqual(await read(outsider, g1), [`room:${general}`, g1]);
    assert.equal(await position(cleo, 'room_id', general), g1);
  });

  await t.test('A new account starts without a backlog; an existing one keeps its baseline.', async () => {
    await sql(`INSERT INTO announcements (author_id, title, body, created_at)
      VALUES (${adminId}, 'Pizza bis 19 Uhr', 'Küche', CURRENT_TIMESTAMP - INTERVAL '1 minute')`);
    const before = await sql(`SELECT read_baseline_at FROM accounts WHERE id = ${anna}`);
    const created = await createParticipant(admin, 'Dora', 'Dahl');
    assert.ok(typeof created === 'object');
    assert.equal(await sql(`SELECT read_baseline_at >= (SELECT max(created_at) FROM chat_messages)
      AND read_baseline_at >= (SELECT max(created_at) FROM announcements)
      AND read_baseline_at > (SELECT read_baseline_at FROM accounts WHERE id = ${anna})
      FROM accounts WHERE nickname = '${created.nickname}'`), 't');
    assert.equal(await sql(`SELECT read_baseline_at FROM accounts WHERE id = ${anna}`), before);
  });

  await t.test('Read announcements stay read across withdrawal and republishing.', async () => {
    const pizza = await sql("SELECT id FROM announcements WHERE title = 'Pizza bis 19 Uhr'");
    const reads = () => sql(`SELECT coalesce(string_agg(account_id::text, ',' ORDER BY account_id), '-')
      FROM announcement_reads WHERE announcement_id = ${pizza}`);
    assert.equal(await markAnnouncementRead({ id: anna, groups: [] }, pizza), 'marked');
    assert.equal(await markAnnouncementRead({ id: anna, groups: [] }, pizza), 'already-read');
    assert.equal(await reads(), anna);
    assert.equal(await setAnnouncementWithdrawn(admin, pizza, true), 'saved');
    // A withdrawn announcement keeps its address and can still be read.
    assert.equal(await markAnnouncementRead({ id: cleo, groups: [] }, pizza), 'marked');
    assert.equal(await setAnnouncementWithdrawn(admin, pizza, false), 'saved');
    assert.equal(await reads(), [anna, cleo].sort((a, b) => Number(a) - Number(b)).join(','));
    for (const id of ['999999999', 'abc', undefined]) assert.equal(await markAnnouncementRead({ id: ben, groups: [] }, id), 'not-found');
    assert.equal(await sql(`SELECT count(*) FROM announcement_reads WHERE account_id = ${ben}`), '0');
    await sql(`DELETE FROM announcements WHERE id = ${pizza}`);
    assert.equal(await sql('SELECT count(*) FROM announcement_reads'), '0');
  });

  await t.test('PostgreSQL secures one chat per read state and one read state per account and chat.', async () => {
    await assert.rejects(sql(`INSERT INTO chat_read_states (account_id, room_id, conversation_id, last_read_created_at, last_read_message_id)
      VALUES (${cleo}, ${internal}, ${conversation}, CURRENT_TIMESTAMP, ${r1})`), check);
    await assert.rejects(sql(`INSERT INTO chat_read_states (account_id, last_read_created_at, last_read_message_id)
      VALUES (${cleo}, CURRENT_TIMESTAMP, ${r1})`), check);
    await assert.rejects(sql(`INSERT INTO chat_read_states (account_id, room_id, last_read_created_at, last_read_message_id)
      VALUES (${anna}, ${internal}, CURRENT_TIMESTAMP, ${r2})`), unique);
    await assert.rejects(sql(`INSERT INTO chat_read_states (account_id, conversation_id, last_read_created_at, last_read_message_id)
      VALUES (${anna}, ${conversation}, CURRENT_TIMESTAMP, ${d1})`), unique);
    await sql(`INSERT INTO announcements (author_id, title, body) VALUES (${adminId}, 'Frühstück', 'Brötchen')`);
    const breakfast = await sql("SELECT id FROM announcements WHERE title = 'Frühstück'");
    await sql(`INSERT INTO announcement_reads (account_id, announcement_id) VALUES (${ben}, ${breakfast})`);
    await assert.rejects(sql(`INSERT INTO announcement_reads (account_id, announcement_id) VALUES (${ben}, ${breakfast})`), unique);
  });

  await t.test('A deleted room takes its read states with it; the others stay.', async () => {
    await sql(`DELETE FROM chat_rooms WHERE id = ${internal}`);
    assert.equal(await sql(`SELECT count(*) FROM chat_read_states WHERE room_id = ${internal}`), '0');
    assert.equal(await position(anna, 'conversation_id', conversation), d4);
    assert.equal(await position(cleo, 'room_id', general), g1);
  });

  await t.test('An account without content of its own stays deletable with read state and read marks.', async () => {
    const breakfast = await sql("SELECT id FROM announcements WHERE title = 'Frühstück'");
    assert.equal(await markAnnouncementRead({ id: cleo, groups: [] }, breakfast), 'marked');
    assert.equal(await deleteParticipant(admin, cleo), 'deleted');
    assert.equal(await sql(`SELECT (SELECT count(*) FROM chat_read_states WHERE account_id = ${cleo})
      + (SELECT count(*) FROM announcement_reads WHERE account_id = ${cleo})`), '0');
  });
});
