import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { entryKey, readEntryRefOf, type Notifications } from '../../src/domain/notifications';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Glocke-1';

test('The bell bundles, reads and signals changes per account.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}')
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, cleo] = [await accountId('Anna'), await accountId('Ben'), await accountId('Cleo')];

  // Ben writes Anna three times and Anna answers; Ben and Cleo have their own conversation.
  const conversation = async (first: string, second: string, messages: [string, string][]) => {
    // One query is one transaction; a conversation only exists together with a message. clock_timestamp()
    // keeps the order of the messages within it.
    await sql([
      `INSERT INTO direct_conversations (first_account_id, second_account_id)
       VALUES (LEAST(${first}, ${second}), GREATEST(${first}, ${second}))`,
      ...messages.map(([sender, body]) => `
        INSERT INTO chat_messages (sender_id, conversation_id, client_message_id, body, created_at)
        SELECT ${sender}, id, gen_random_uuid(), '${body}', clock_timestamp() FROM direct_conversations
        WHERE first_account_id = LEAST(${first}, ${second}) AND second_account_id = GREATEST(${first}, ${second})`),
    ].join(';'));
  };
  await conversation(anna, ben, [[ben, 'Eins'], [ben, 'Zwei'], [ben, 'Drei'], [anna, 'Meine Antwort']]);
  await conversation(ben, cleo, [[cleo, 'Nur für Ben']]);

  const signIn = async (nickname: string, secret = password) => {
    const Cookie = (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
    const post = (path: string, body: BodyInit, headers: Record<string, string> = {}, from = origin) =>
      request(path, { method: 'POST', headers: { Cookie, Origin: from, ...headers }, body });
    return {
      Cookie,
      post,
      async bell() {
        const response = await request('/notifications', { headers: { Cookie } });
        assert.equal(response.status, 200);
        return await response.json() as Notifications;
      },
      read: async (entries: unknown, from = origin) =>
        (await post('/notifications/read', JSON.stringify({ entries }), { 'Content-Type': 'application/json' }, from)).status,
    };
  };
  const asAdmin = await signIn('Admin', 'Admin-Test-123');
  let asAnna = await signIn('Anna');

  // Signed out there is nothing, and a foreign page cannot read for anyone.
  assert.equal((await request('/notifications')).status, 401);

  const connect = async (Cookie: string) => {
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    await once(socket as never, 'connect');
    return socket;
  };
  const signal = (socket: Awaited<ReturnType<typeof connect>>, event = 'notifications:changed') =>
    new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('No signal arrived.')), 5_000);
      socket.once(event, () => { clearTimeout(timeout); resolve(); });
    });
  const [first, second, other] = [await connect(asAnna.Cookie), await connect(asAnna.Cookie), await connect((await signIn('Ben')).Cookie)];

  // A published announcement reaches every connection as a signal.
  const published = [signal(first), signal(second), signal(other)];
  const created = await asAdmin.post('/announcements/create', new URLSearchParams({ title: 'Pizza bis 19 Uhr', body: '**Jetzt** bestellen.' }));
  assert.equal(created.status, 200);
  const { id: pizza } = await created.json() as { id: string };
  await Promise.all(published);

  const before = await asAnna.bell();
  assert.deepEqual(before.fresh.map(entryKey), [`announcement:${pizza}`, `direct:${ben}`]);
  assert.deepEqual(before.earlier, []);
  const [announcement, message] = before.fresh;
  assert.ok(announcement?.kind === 'announcement' && message?.kind === 'direct');
  assert.equal(announcement.preview, 'Jetzt bestellen.');
  // The own answer neither counts nor shows.
  assert.equal(message.count, 3);
  assert.equal(message.preview, 'Drei');
  assert.equal(message.partner.nickname, 'Ben');
  // The author is not notified.
  assert.deepEqual((await asAdmin.bell()).fresh, []);

  // Malformed and foreign requests change nothing; so does a message of a conversation Anna is not part of.
  assert.equal(await asAnna.read([]), 400);
  assert.equal(await asAnna.read([{ kind: 'room', id: '1' }]), 400);
  assert.equal(await asAnna.read([readEntryRefOf(message)], 'http://example.invalid'), 403);
  const foreign = await sql(`SELECT id FROM chat_messages WHERE sender_id = ${cleo}`);
  assert.equal(await asAnna.read([{ kind: 'message', messageId: foreign }]), 200);
  assert.equal((await asAnna.bell()).fresh.length, 2);
  assert.equal(await sql(`SELECT count(*) FROM chat_read_states WHERE account_id = ${anna}`), '0');

  // Reading the conversation signals all of Anna's connections; after signing in again it is under "Earlier".
  const readElsewhere = [signal(first, 'chat:read'), signal(second, 'chat:read')];
  assert.equal(await asAnna.read([readEntryRefOf(message)]), 200);
  await Promise.all(readElsewhere);
  asAnna = await signIn('Anna');
  const after = await asAnna.bell();
  assert.deepEqual(after.fresh.map(entryKey), [`announcement:${pizza}`]);
  assert.deepEqual(after.earlier.map(entryKey), [`direct:${ben}`]);
  assert.equal(after.earlier[0]?.kind === 'direct' && after.earlier[0].count, 0);

  // "Mark all as read" empties "New".
  assert.equal(await asAnna.read(after.fresh.map(readEntryRefOf)), 200);
  const done = await asAnna.bell();
  assert.deepEqual(done.fresh, []);
  assert.deepEqual(done.earlier.map(entryKey), [`announcement:${pizza}`, `direct:${ben}`]);

  // Reading what is read already tells nobody, so opening an announcement again reloads nothing.
  let signals = 0;
  const countSignal = () => { signals += 1; };
  first.on('notifications:changed', countSignal);
  first.on('chat:read', countSignal);
  assert.equal(await asAnna.read([...done.earlier.map(readEntryRefOf)]), 200);
  // A signal of that request would have arrived before the answer to this one.
  await first.timeout(5_000).emitWithAck('chat:join', {});
  assert.equal(signals, 0);
  first.off('notifications:changed', countSignal);
  first.off('chat:read', countSignal);

  // A withdrawn announcement leaves both sections; published again it stays read.
  const state = async (value: 'withdraw' | 'restore') => {
    const told = signal(first);
    await asAdmin.post(`/announcements/${pizza}/withdraw`, new URLSearchParams({ state: value }));
    await told;
  };
  await state('withdraw');
  assert.deepEqual((await asAnna.bell()).earlier.map(entryKey), [`direct:${ben}`]);
  await state('restore');
  const restored = await asAnna.bell();
  assert.deepEqual(restored.fresh, []);
  assert.deepEqual(restored.earlier.map(entryKey), [`announcement:${pizza}`, `direct:${ben}`]);
});
