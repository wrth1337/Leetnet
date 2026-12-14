import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryName, type ChatListEntry } from '../../src/domain/chat-list';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The chat list contains per account only readable rooms and own conversations, by latest activity.', async (t) => {
  const { installation: { sql }, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Orga';
    INSERT INTO chat_rooms (name, created_at) VALUES
      ('Intern', '2026-01-03Z'), ('Leer', '2026-01-05Z'), ('Verborgen', '2026-01-09Z');
    UPDATE chat_rooms SET created_at = '2026-01-01Z' WHERE is_system;
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name IN ('Intern', 'Leer') AND g.name = 'Orga';
  `);
  const message = (sender: string, chat: string, body: string | null, time: string) => sql(`
    INSERT INTO chat_messages (sender_id, ${chat.startsWith('direct:') ? 'conversation_id' : 'room_id'},
                               client_message_id, body, removed_at, created_at)
    SELECT a.id, ${chat.startsWith('direct:') ? chat.slice(7) : `(SELECT id FROM chat_rooms WHERE name = '${chat}')`},
           gen_random_uuid(), ${body === null ? 'NULL, CURRENT_TIMESTAMP' : `'${body}', NULL`}, '${time}'
    FROM accounts a WHERE a.nickname = '${sender}'`);
  const conversation = async (first: string, second: string, body: string, time: string) => sql(`
    WITH pair AS (SELECT min(id) AS low, max(id) AS high FROM accounts WHERE nickname IN ('${first}', '${second}')),
    created AS (INSERT INTO direct_conversations (first_account_id, second_account_id)
                SELECT low, high FROM pair RETURNING id)
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
    SELECT a.id, created.id, gen_random_uuid(), '${body}', '${time}' FROM accounts a, created
    WHERE a.nickname = '${first}'`);

  await message('Ben', 'Allgemein', 'Erste', '2026-01-02Z');
  await message('Cleo', 'Allgemein', 'x'.repeat(300), '2026-01-04Z');
  await message('Anna', 'Intern', 'Alt', '2026-01-06Z');
  await message('Ben', 'Intern', null, '2026-01-07Z');
  await message('Ben', 'Verborgen', 'Geheim', '2026-01-10Z');
  await conversation('Anna', 'Ben', 'Hallo Ben', '2026-01-08Z');
  await conversation('Ben', 'Cleo', 'Hallo Cleo', '2026-01-11Z');

  const list = async (nickname: string, password = 'Passwort-Chat-1') => {
    const cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const response = await request('/chat/list', { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return (await response.json() as { chats: ChatListEntry[] }).chats;
  };
  const summary = (entries: ChatListEntry[]) =>
    entries.map((entry) => [entry.kind, entryName(entry), entry.lastMessage?.body?.slice(0, 10) ?? null]);

  const anna = await list('Anna');
  assert.deepEqual(summary(anna), [
    ['direct', 'Ben', 'Hallo Ben'],
    ['room', 'Intern', null],
    ['room', 'Leer', null],
    ['room', 'Allgemein', 'xxxxxxxxxx'],
  ]);
  // The removed message is the preview, an empty room has none, and long messages are shortened.
  assert.deepEqual(
    [anna[1]!.lastMessage?.body, anna[1]!.lastMessage?.senderNickname, anna[2]!.lastMessage], [null, 'Ben', null]);
  assert.equal(anna[3]!.lastMessage?.body?.length, 200);

  assert.deepEqual(summary(await list('Cleo')), [
    ['direct', 'Ben', 'Hallo Cleo'],
    ['room', 'Allgemein', 'xxxxxxxxxx'],
  ]);

  // An admin reads every room, but no conversation of others.
  assert.deepEqual((await list('Admin', 'Admin-Test-123')).map(entryName), ['Verborgen', 'Intern', 'Leer', 'Allgemein']);
  assert.equal((await request('/chat/list')).status, 401);
});
