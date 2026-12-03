import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryName, type ChatListEntry } from '../../src/domain/chat-list';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Favoriten gehören einem Konto und setzen Lesezugriff auf den Chat voraus.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Chat-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Anna' AND g.name = 'Orga';
    INSERT INTO chat_rooms (name) VALUES ('Intern');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'read' FROM chat_rooms r, groups g WHERE r.name = 'Intern' AND g.name = 'Orga';
    WITH pair AS (SELECT min(id) AS low, max(id) AS high FROM accounts WHERE nickname IN ('Anna', 'Ben')),
    created AS (INSERT INTO direct_conversations (first_account_id, second_account_id)
                SELECT low, high FROM pair RETURNING id)
    INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body)
    SELECT a.id, created.id, gen_random_uuid(), 'Hallo' FROM accounts a, created WHERE a.nickname = 'Anna';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const roomId = (name: string) => sql(`SELECT id FROM chat_rooms WHERE name = '${name}'`);
  const [anna, ben, intern] = [await accountId('Anna'), await accountId('Ben'), await roomId('Intern')];
  const internRoom = `/chat/rooms/${intern}`;

  const signIn = async (nickname: string, password = 'Passwort-Chat-1') => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    return {
      mark: async (address: string, method: 'PUT' | 'DELETE' = 'PUT', from = origin) =>
        (await request(`${address}/favorite`, { method, headers: { Cookie, Origin: from } })).status,
      favorites: async () => {
        const response = await request('/chat/list', { headers: { Cookie } });
        const { chats } = await response.json() as { chats: ChatListEntry[] };
        return chats.filter((entry) => entry.favorite).map(entryName).sort();
      },
    };
  };
  const [asAnna, asBen, asCleo, asAdmin] = [
    await signIn('Anna'), await signIn('Ben'), await signIn('Cleo'), await signIn('Admin', 'Admin-Test-123'),
  ];
  const stored = () => sql('SELECT count(*) FROM chat_favorites');

  // A room and a conversation; repeating a choice changes nothing.
  assert.equal(await asAnna.mark(internRoom), 200);
  assert.equal(await asAnna.mark(internRoom), 200);
  assert.equal(await asAnna.mark(`/chat/direct/${ben}`), 200);
  assert.deepEqual(await asAnna.favorites(), ['Ben', 'Intern']);
  assert.equal(await stored(), '2');
  // The partner has an own choice.
  assert.deepEqual(await asBen.favorites(), []);
  assert.equal(await asBen.mark(`/chat/direct/${anna}`), 200);
  assert.deepEqual(await asBen.favorites(), ['Anna']);
  assert.equal(await asAnna.mark(`/chat/direct/${ben}`, 'DELETE'), 200);
  assert.equal(await asAnna.mark(`/chat/direct/${ben}`, 'DELETE'), 200);
  assert.deepEqual(await asAnna.favorites(), ['Intern']);
  assert.deepEqual(await asBen.favorites(), ['Anna']);

  // Unreadable and unknown rooms, and conversations the account takes no part in.
  const before = await stored();
  assert.equal(await asBen.mark(internRoom), 404);
  assert.equal(await asBen.mark('/chat/rooms/999999'), 404);
  assert.equal(await asBen.mark('/chat/rooms/abc'), 404);
  assert.equal(await asCleo.mark(`/chat/direct/${anna}`), 404);
  assert.equal(await asCleo.mark(`/chat/direct/${ben}`), 404);
  assert.equal(await asAdmin.mark(`/chat/direct/${anna}`), 404);
  assert.equal(await asCleo.mark(`/chat/direct/${await accountId('Cleo')}`), 404);
  assert.equal(await asAnna.mark(`/chat/rooms/${await roomId('Allgemein')}`, 'PUT', 'http://fremd.test'), 403);
  assert.equal((await request(`${internRoom}/favorite`, { method: 'PUT', headers: { Origin: origin } })).status, 401);
  assert.equal(await stored(), before);

  // Without read access the favorite is neither listed nor changeable.
  await sql('DELETE FROM group_memberships WHERE group_id = (SELECT id FROM groups WHERE name = \'Orga\')');
  assert.deepEqual(await asAnna.favorites(), []);
  assert.equal(await asAnna.mark(internRoom, 'DELETE'), 404);
});
