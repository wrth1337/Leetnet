import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

// SQLSTATE codes PostgreSQL reports for the chat constraints.
const unique = { code: '23505' };
const check = { code: '23514' };
const foreignKey = { code: '23503' };

const clientId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('Das Chatschema sichert Räume, Gespräche, Nachrichten und Favoriten in PostgreSQL ab.', async (t) => {
  // A copy of the migrated and initialized template database: the chat schema on an empty installation.
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const { sql } = installation;
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', 'test-hash'), ('Ben', 'Ben', 'Berg', 'test-hash'),
      ('Cleo', 'Cleo', 'Claus', 'test-hash'), ('Dora', 'Dora', 'Dahl', 'test-hash');
    INSERT INTO groups (name) VALUES ('Orga'), ('Küche');
    INSERT INTO chat_rooms (name) VALUES ('Orga-Infos');
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const anna = await accountId('Anna');
  const ben = await accountId('Ben');
  const cleo = await accountId('Cleo');
  const dora = await accountId('Dora');
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const orgaInfo = await sql("SELECT id FROM chat_rooms WHERE name = 'Orga-Infos'");
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const kitchen = await sql("SELECT id FROM groups WHERE name = 'Küche'");
  const roomMessage = (sender: string, room: string, n: number, body = "'Hallo'") =>
    `INSERT INTO chat_messages (sender_id, room_id, client_message_id, body) VALUES (${sender}, ${room}, '${clientId(n)}', ${body})`;

  await t.test('„Allgemein“ ist der einzige, unveränderliche Systemraum ohne Freigaben.', async () => {
    assert.equal(await sql('SELECT name FROM chat_rooms WHERE is_system'), 'Allgemein');
    await assert.rejects(sql(`UPDATE chat_rooms SET name = 'Plaudern' WHERE id = ${general}`), check);
    await assert.rejects(sql(`UPDATE chat_rooms SET is_system = false WHERE id = ${general}`), check);
    await assert.rejects(sql(`DELETE FROM chat_rooms WHERE id = ${general}`), check);
    // Only name and system flag are guarded; other columns stay writable for later migrations.
    await sql(`UPDATE chat_rooms SET name = name, created_at = created_at WHERE id = ${general}`);
    await assert.rejects(sql(`UPDATE chat_rooms SET is_system = true WHERE id = ${orgaInfo}`), check);
    await assert.rejects(sql("INSERT INTO chat_rooms (name, is_system) VALUES ('Zweiter', true)"), unique);
    await assert.rejects(sql(`INSERT INTO chat_room_grants (room_id, group_id, access) VALUES (${general}, ${orga}, 'read')`), foreignKey);
    await assert.rejects(
      sql(`INSERT INTO chat_room_grants (room_id, room_is_system, group_id, access) VALUES (${general}, true, ${orga}, 'read')`), check,
    );
    assert.equal(await sql(`SELECT name || ':' || count(*) OVER () FROM chat_rooms WHERE is_system`), 'Allgemein:1');
  });

  await t.test('Raumnamen sind ohne Groß-/Kleinschreibung eindeutig; je Gruppe gibt es eine Freigabe zum Lesen oder Schreiben.', async () => {
    await assert.rejects(sql("INSERT INTO chat_rooms (name) VALUES ('orga-infos')"), unique);
    await assert.rejects(sql("INSERT INTO chat_rooms (name) VALUES ('ALLGEMEIN')"), unique);
    await assert.rejects(sql("INSERT INTO chat_rooms (name) VALUES ('   ')"), check);
    await assert.rejects(sql(`INSERT INTO chat_rooms (name) VALUES ('${'x'.repeat(81)}')`), check);
    await sql(`INSERT INTO chat_room_grants (room_id, group_id, access) VALUES (${orgaInfo}, ${orga}, 'write'), (${orgaInfo}, ${kitchen}, 'read')`);
    await assert.rejects(sql(`INSERT INTO chat_room_grants (room_id, group_id, access) VALUES (${orgaInfo}, ${orga}, 'read')`), unique);
    await assert.rejects(sql(`UPDATE chat_room_grants SET access = 'moderate' WHERE group_id = ${kitchen}`), check);
    assert.equal(
      await sql(`SELECT string_agg(g.name || ':' || r.access, ',' ORDER BY g.name) FROM chat_room_grants r JOIN groups g ON g.id = r.group_id`),
      'Küche:read,Orga:write',
    );
  });

  await t.test('Ein Gespräch verbindet zwei verschiedene Konten, einmal je Paar, und entsteht nur mit seiner ersten Nachricht.', async () => {
    const start = (from: string, to: string, n: number) => `BEGIN;
      INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (LEAST(${from}, ${to}), GREATEST(${from}, ${to}));
      INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
        SELECT ${from}, id, '${clientId(n)}', 'Hi' FROM direct_conversations
        WHERE first_account_id = LEAST(${from}, ${to}) AND second_account_id = GREATEST(${from}, ${to});
      COMMIT;`;
    await assert.rejects(sql(`INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (${anna}, ${anna})`), check);
    await assert.rejects(
      sql(`INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (GREATEST(${anna}, ${ben}), LEAST(${anna}, ${ben}))`), check,
    );
    // Without a message in the same transaction the conversation is rejected at commit.
    await assert.rejects(sql(`INSERT INTO direct_conversations (first_account_id, second_account_id) VALUES (${anna}, ${ben})`), check);
    assert.equal(await sql('SELECT count(*) FROM direct_conversations'), '0');

    await sql(start(anna, ben, 1));
    // The partner starting from the other side hits the same pair.
    await assert.rejects(sql(start(ben, anna, 2)), unique);
    assert.equal(await sql(`SELECT count(*) || ':' || (SELECT count(*) FROM chat_messages) FROM direct_conversations`), '1:1');
  });

  await t.test('Nachrichten gehören zu genau einem Chat, haben 1 bis 2000 Zeichen und eine Sende-ID je Absender.', async () => {
    const conversation = await sql('SELECT id FROM direct_conversations');
    await assert.rejects(sql(`INSERT INTO chat_messages (sender_id, room_id, conversation_id, client_message_id, body)
      VALUES (${anna}, ${general}, ${conversation}, '${clientId(10)}', 'Beides')`), check);
    await assert.rejects(sql(`INSERT INTO chat_messages (sender_id, client_message_id, body) VALUES (${anna}, '${clientId(11)}', 'Nichts')`), check);
    await assert.rejects(sql(roomMessage(anna, general, 12, "'   '")), check);
    await assert.rejects(sql(roomMessage(anna, general, 13, `repeat('a', 2001)`)), check);
    await sql(roomMessage(anna, general, 14, `repeat('a', 2000)`));
    // Repeating a send with the same client id is refused; another sender may use the same id.
    await assert.rejects(sql(roomMessage(anna, orgaInfo, 14)), unique);
    await sql(roomMessage(ben, general, 14));
    assert.equal(await sql(`SELECT count(*) FROM chat_messages WHERE client_message_id = '${clientId(14)}'`), '2');
  });

  await t.test('Moderation entfernt den Inhalt einer Raumnachricht und behält die Zeile; 1:1-Nachrichten werden nicht moderiert.', async () => {
    const message = await sql(`SELECT id FROM chat_messages WHERE sender_id = ${ben} AND room_id = ${general}`);
    await assert.rejects(sql(`UPDATE chat_messages SET removed_at = CURRENT_TIMESTAMP WHERE id = ${message}`), check);
    await sql(`UPDATE chat_messages SET removed_at = CURRENT_TIMESTAMP, body = NULL WHERE id = ${message}`);
    assert.equal(await sql(`SELECT sender_id || ':' || room_id || ':' || coalesce(body, '-') FROM chat_messages WHERE id = ${message}`),
      `${ben}:${general}:-`);
    await assert.rejects(sql('UPDATE chat_messages SET removed_at = CURRENT_TIMESTAMP, body = NULL WHERE conversation_id IS NOT NULL'), check);
    await assert.rejects(sql(`UPDATE chat_messages SET body = NULL WHERE id <> ${message} AND room_id IS NOT NULL`), check);
  });

  await t.test('Favoriten gehören einem Konto und verweisen je einmal auf genau einen Raum oder ein Gespräch.', async () => {
    const conversation = await sql('SELECT id FROM direct_conversations');
    await sql(`INSERT INTO chat_favorites (account_id, room_id) VALUES (${anna}, ${orgaInfo}), (${dora}, ${orgaInfo});
      INSERT INTO chat_favorites (account_id, conversation_id) VALUES (${anna}, ${conversation})`);
    await assert.rejects(sql(`INSERT INTO chat_favorites (account_id, room_id) VALUES (${anna}, ${orgaInfo})`), unique);
    await assert.rejects(sql(`INSERT INTO chat_favorites (account_id, conversation_id) VALUES (${anna}, ${conversation})`), unique);
    await assert.rejects(sql(`INSERT INTO chat_favorites (account_id, room_id, conversation_id) VALUES (${ben}, ${general}, ${conversation})`), check);
    await assert.rejects(sql(`INSERT INTO chat_favorites (account_id) VALUES (${ben})`), check);
    assert.equal(await sql('SELECT count(*) FROM chat_favorites'), '3');
    // Deleting a room or conversation finds its favorites through these indexes.
    assert.equal(await sql(`SELECT count(*) FROM pg_indexes WHERE tablename = 'chat_favorites'
      AND indexname IN ('chat_favorites_room_id_idx', 'chat_favorites_conversation_id_idx')`), '2');
  });

  await t.test('Ein gelöschter Raum nimmt Freigaben, Favoriten und Nachrichten mit; andere Chats bleiben.', async () => {
    await sql(`INSERT INTO chat_rooms (name) VALUES ('Intern');
      INSERT INTO chat_room_grants (room_id, group_id, access) SELECT id, ${orga}, 'write' FROM chat_rooms WHERE name = 'Intern';
      INSERT INTO chat_favorites (account_id, room_id) SELECT ${cleo}, id FROM chat_rooms WHERE name = 'Intern';
      ${roomMessage(cleo, "(SELECT id FROM chat_rooms WHERE name = 'Intern')", 20)}`);
    const counts = () => sql(`SELECT (SELECT count(*) FROM chat_room_grants) || '/' || (SELECT count(*) FROM chat_favorites)
      || '/' || (SELECT count(*) FROM chat_messages)`);
    assert.equal(await counts(), '3/4/4');
    await sql("DELETE FROM chat_rooms WHERE name = 'Intern'");
    assert.equal(await counts(), '2/3/3');
  });

  await t.test('Gruppen- und Kontolöschung über die Verwaltung beachten Raumfreigaben, Favoriten und Chatinhalte.', async () => {
    const response = await login('Admin', 'Admin-Test-123');
    assert.equal(response.status, 303);
    const admin = response.headers.get('set-cookie')!.split(';', 1)[0]!;
    const act = (resource: string, id: string) => request(`/admin/api/${resource}/${id}`, {
      method: 'POST',
      headers: { Cookie: admin, Origin: origin },
      body: new URLSearchParams({ intent: 'delete' }),
    });

    // A deleted group takes its room grants along.
    assert.equal((await act('groups', kitchen)).status, 200);
    assert.equal(await sql(`SELECT count(*) FROM chat_room_grants WHERE room_id = ${orgaInfo}`), '1');

    // An account with only a favorite is deleted together with it.
    assert.equal((await act('participants', dora)).status, 200);
    assert.equal(await sql(`SELECT count(*) FROM chat_favorites WHERE account_id = ${dora}`), '0');

    // Senders keep their account and their chats.
    for (const id of [anna, ben]) {
      const refused = await act('participants', id);
      assert.equal(refused.status, 409);
      assert.equal((await refused.json() as { reason?: string }).reason, 'has-content');
    }
    // So does a conversation partner without own messages.
    await sql(`DELETE FROM chat_messages WHERE sender_id = ${ben}`);
    const partner = await act('participants', ben);
    assert.equal(partner.status, 409);
    assert.equal((await partner.json() as { reason?: string }).reason, 'has-content');
    assert.equal(await sql(`SELECT count(*) FROM accounts WHERE id IN (${anna}, ${ben})`), '2');
  });
});
