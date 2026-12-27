import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { ChatMessage } from '../../src/domain/chat-messages';
import { reactionEmojis, type MessageReaction } from '../../src/domain/reactions';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Chat-1';

type Sent = { ok: true; message: ChatMessage } | { ok: false; error: string };
type Reacted = { ok: true; messageId: string; reactions: MessageReaction[] } | { ok: false; error: string };
type Event = { chat: object; messageId: string; reactions: MessageReaction[] };

const [thumbs, heart] = reactionEmojis;

// Anna writes. Ben and Cleo read the room "Crew" (Cleo is deactivated later), Dora is no member of Crew.
async function start(t: TestContext) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, origin, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}'),
      ('Dora', 'Dora', 'Dietz', '${hash}');
    INSERT INTO groups (name) VALUES ('Crew');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname IN ('Anna', 'Ben', 'Cleo') AND g.name = 'Crew';
    INSERT INTO chat_rooms (name) VALUES ('Crewraum');
    INSERT INTO chat_room_grants (room_id, group_id, access)
      SELECT r.id, g.id, 'write' FROM chat_rooms r, groups g WHERE r.name = 'Crewraum' AND g.name = 'Crew';
  `);
  const id = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const crewRoom = await sql("SELECT id FROM chat_rooms WHERE name = 'Crewraum'");
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const cookieOf = async (nickname: string, secret = password) => {
    const cookie = (await login(nickname, secret)).headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const connect = (cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  const react = (socket: Socket, messageId: string, emoji: unknown) =>
    socket.timeout(5_000).emitWithAck('chat:react', { messageId, emoji }) as Promise<Reacted>;
  // The events of one kind that reach a socket, collected from now on.
  const collect = (socket: Socket, event: string) => {
    const seen: unknown[] = [];
    socket.on(event, (payload: unknown) => seen.push(payload));
    return seen;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
  const send = (socket: Socket, chat: object, body: string, mentions: unknown, clientMessageId = randomUUID()) =>
    socket.timeout(5_000).emitWithAck('chat:send', { chat, clientMessageId, body, mentions }) as Promise<Sent>;
  const history = async (cookie: string, room: string) => {
    const response = await request(`/chat/rooms/${room}/messages`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return (await response.json() as { messages: ChatMessage[] }).messages;
  };
  return { ...app, sql, id, crewRoom, general, cookieOf, connect, send, react, collect, settle, history };
}

test('Reactions toggle per account and emoji, and only the readers of the room hear of them.', async (t) => {
  const { sql, crewRoom, cookieOf, connect, send, react, collect, settle, history } = await start(t);
  const [anna, ben, dora] = [await connect(await cookieOf('Anna')), await connect(await cookieOf('Ben')), await connect(await cookieOf('Dora'))];
  const sent = await send(anna, { kind: 'room', id: crewRoom }, 'Hallo', []);
  assert.ok(sent.ok);
  const [heardByAnna, heardByDora, bell] = [collect(anna, 'chat:reactions'), collect(dora, 'chat:reactions'), collect(ben, 'notifications:changed')];

  const first = await react(ben, sent.message.id, thumbs);
  assert.ok(first.ok);
  assert.deepEqual(first.reactions.map(({ emoji, accounts }) => [emoji, accounts.map(({ nickname }) => nickname)]), [[thumbs, ['Ben']]]);
  assert.ok((await react(anna, sent.message.id, thumbs)).ok);
  const second = await react(anna, sent.message.id, heart);
  assert.ok(second.ok);
  assert.deepEqual(second.reactions.map(({ emoji, accounts }) => [emoji, accounts.length]), [[thumbs, 2], [heart, 1]]);
  assert.equal(await sql('SELECT count(*) FROM chat_message_reactions'), '3');

  // The history carries them, with the current nickname.
  await sql("UPDATE accounts SET nickname = 'Benny' WHERE nickname = 'Ben'");
  const [stored] = await history(await cookieOf('Anna'), crewRoom);
  assert.deepEqual(stored!.reactions[0]!.accounts.map(({ nickname }) => nickname), ['Benny', 'Anna']);

  // The same click again takes the reaction back; the others stay.
  const taken = await react(anna, sent.message.id, thumbs);
  assert.ok(taken.ok);
  assert.deepEqual(taken.reactions.map(({ emoji, accounts }) => [emoji, accounts.length]), [[thumbs, 1], [heart, 1]]);
  assert.equal(await sql('SELECT count(*) FROM chat_message_reactions'), '2');

  await settle();
  assert.equal(heardByAnna.length, 4);
  assert.equal((heardByAnna.at(-1) as Event).messageId, sent.message.id);
  assert.deepEqual(heardByDora, [], 'Dora does not read Crewraum');
  assert.deepEqual(bell, [], 'Reactions notify nobody');
});

test('Reactions need the right to read, one of the six emojis and a message that still exists.', async (t) => {
  const { sql, crewRoom, general, cookieOf, connect, send, react, request, origin } = await start(t);
  const [anna, dora] = [await connect(await cookieOf('Anna')), await connect(await cookieOf('Dora'))];
  const sent = await send(anna, { kind: 'room', id: crewRoom }, 'Hallo', []);
  const open = await send(anna, { kind: 'room', id: general }, 'Offen', []);
  assert.ok(sent.ok && open.ok);

  assert.deepEqual(await react(dora, sent.message.id, thumbs), { ok: false, error: 'not-found' });
  assert.deepEqual(await react(dora, '999999', thumbs), { ok: false, error: 'not-found' });
  assert.deepEqual(await react(anna, sent.message.id, '\u{1F4A9}'), { ok: false, error: 'invalid' });
  assert.deepEqual(await react(anna, sent.message.id, { emoji: thumbs }), { ok: false, error: 'invalid' });
  assert.deepEqual(await react(anna, 'x', thumbs), { ok: false, error: 'invalid' });
  assert.equal(await sql('SELECT count(*) FROM chat_message_reactions'), '0');
  assert.ok((await react(dora, open.message.id, thumbs)).ok);

  // Moderation removes the reactions with the text, and nothing can be added to a removed message.
  assert.ok((await react(anna, sent.message.id, heart)).ok);
  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const removed = await request(`/chat/rooms/${crewRoom}/messages/${sent.message.id}`, { method: 'DELETE', headers: { Cookie: admin, Origin: origin } });
  assert.equal(removed.status, 200);
  assert.equal(await sql(`SELECT count(*) FROM chat_message_reactions WHERE message_id = ${sent.message.id}`), '0');
  assert.deepEqual(await react(anna, sent.message.id, heart), { ok: false, error: 'not-found' });
});

test('Whoever reads a room reacts to its whole history, also to messages from before joining.', async (t) => {
  const { sql, id, crewRoom, cookieOf, connect, send, react, history } = await start(t);
  const anna = await connect(await cookieOf('Anna'));
  const earlier = await send(anna, { kind: 'room', id: crewRoom }, 'Vor dem Beitritt', []);
  assert.ok(earlier.ok);
  await sql(`INSERT INTO group_memberships (account_id, group_id) SELECT ${await id('Dora')}, g.id FROM groups g WHERE g.name = 'Crew'`);

  const cookie = await cookieOf('Dora');
  assert.deepEqual((await history(cookie, crewRoom)).map(({ body }) => body), ['Vor dem Beitritt']);
  assert.ok((await react(await connect(cookie), earlier.message.id, thumbs)).ok);
});

test('Direct conversations have reactions for their two participants only, and switching the function off stops them.', async (t) => {
  const { sql, id, cookieOf, connect, send, react, collect, settle } = await start(t);
  const [anna, ben, dora] = [await connect(await cookieOf('Anna')), await connect(await cookieOf('Ben')), await connect(await cookieOf('Dora'))];
  const sent = await send(anna, { kind: 'direct', accountId: await id('Ben') }, 'Privat', []);
  assert.ok(sent.ok);
  const [heardByAnna, heardByDora] = [collect(anna, 'chat:reactions'), collect(dora, 'chat:reactions')];

  assert.ok((await react(ben, sent.message.id, heart)).ok);
  assert.deepEqual(await react(dora, sent.message.id, heart), { ok: false, error: 'not-found' });
  await settle();
  assert.equal(heardByAnna.length, 1);
  assert.deepEqual(heardByDora, []);

  await sql("UPDATE installation SET disabled_features = ARRAY['reactions']");
  assert.deepEqual(await react(ben, sent.message.id, thumbs), { ok: false, error: 'feature-off' });
  assert.equal(await sql('SELECT count(*) FROM chat_message_reactions'), '1');
});

test('A reaction does not keep an account from being deleted, and the table allows only the six emojis.', async (t) => {
  const { sql, id, cookieOf, connect, send, react } = await start(t);
  const [anna, dora] = [await connect(await cookieOf('Anna')), await connect(await cookieOf('Dora'))];
  const open = await send(anna, { kind: 'room', id: (await sql('SELECT id FROM chat_rooms WHERE is_system')) }, 'Offen', []);
  assert.ok(open.ok);
  assert.ok((await react(dora, open.message.id, thumbs)).ok);
  await assert.rejects(sql(`INSERT INTO chat_message_reactions (message_id, account_id, emoji) VALUES (${open.message.id}, ${await id('Dora')}, 'x')`));
  await sql("DELETE FROM accounts WHERE nickname = 'Dora'");
  assert.equal(await sql('SELECT count(*) FROM chat_message_reactions'), '0');
});
