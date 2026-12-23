import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Live-1';
// A little more than the wait of 5 s plus the window of 2 s.
const settled = () => sleep(7_500);

type Heard = { lists: { online: string[] }[]; changes: { online: string[]; offline: string[] }[] };

function connect(t: TestContext, origin: string, cookie: string) {
  const socket: Socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  const heard: Heard = { lists: [], changes: [] };
  socket.on('presence:list', (list) => heard.lists.push(list));
  socket.on('presence:changed', (change) => heard.changes.push(change));
  return new Promise<{ socket: Socket; heard: Heard }>((resolve, reject) => {
    socket.once('connect', () => resolve({ socket, heard }));
    socket.once('connect_error', reject);
  });
}

test('Presence reaches everybody after a wait, counts tabs, and never shows hidden accounts.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
    ('Anna', 'Anna', 'Arndt', '${hash}'), ('Ben', 'Ben', 'Berg', '${hash}'), ('Cleo', 'Cleo', 'Claus', '${hash}')`);
  const id = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const cookieOf = async (nickname: string) => {
    const response = await login(nickname, password);
    return response.headers.getSetCookie()[0]!.split(';')[0]!;
  };
  const [annaCookie, benCookie, cleoCookie] = [await cookieOf('Anna'), await cookieOf('Ben'), await cookieOf('Cleo')];
  const post = (cookie: string, path: string, fields: Record<string, string>) => request(path, {
    method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields),
  });
  const [anna, ben, cleo] = [await id('Anna'), await id('Ben'), await id('Cleo')];

  assert.equal((await post(cleoCookie, '/account/online-status', { status: 'maybe' })).status, 422);
  assert.equal((await post(cleoCookie, '/account/online-status', { status: 'off' })).status, 200);
  assert.equal(await sql(`SELECT show_online_status FROM accounts WHERE id = ${cleo}`), 'f');

  const first = await connect(t, origin, annaCookie);
  await connect(t, origin, cleoCookie);
  // Nobody is told about a connection that has just opened.
  assert.deepEqual(first.heard.lists, [{ online: [] }]);
  await settled();
  assert.deepEqual(first.heard.changes, [{ online: [anna], offline: [] }]);

  await t.test('A new connection learns who is online once, hidden accounts missing.', async () => {
    const second = await connect(t, origin, benCookie);
    await sleep(300);
    assert.deepEqual(second.heard.lists, [{ online: [anna] }]);
    await settled();
    assert.deepEqual(first.heard.changes.at(-1), { online: [ben], offline: [] });
    assert.ok(first.heard.changes.every((change) => !change.online.includes(cleo)));
  });

  await t.test('Closing one of two tabs changes nothing, closing the last one announces "offline" after the wait.', async () => {
    const tab = await connect(t, origin, annaCookie);
    tab.socket.disconnect();
    await settled();
    assert.ok(first.heard.changes.every((change) => !change.offline.includes(anna)));
    first.socket.disconnect();
    const watcher = await connect(t, origin, benCookie);
    await settled();
    assert.deepEqual(watcher.heard.changes.at(-1), { online: [], offline: [anna] });
  });

  await t.test('Showing the status again makes the account appear, hiding it makes it disappear.', async () => {
    const watcher = await connect(t, origin, benCookie);
    assert.equal((await post(cleoCookie, '/account/online-status', { status: 'on' })).status, 200);
    await settled();
    assert.deepEqual(watcher.heard.changes.at(-1), { online: [cleo], offline: [] });
    assert.equal((await post(cleoCookie, '/account/online-status', { status: 'off' })).status, 200);
    await settled();
    assert.deepEqual(watcher.heard.changes.at(-1), { online: [], offline: [cleo] });
  });
});

test('A switched-off area sends no presence.', async (t) => {
  const { installation: { sql }, origin, request, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Anna', 'Anna', 'Arndt', '${hash}')`);
  const admin = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const anna = (await login('Anna', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const off = await request('/admin/api/features', {
    method: 'POST', headers: { Cookie: admin, Origin: origin }, body: new URLSearchParams({ feature: 'presence', enabled: 'off' }),
  });
  assert.equal(off.status, 200);
  const { heard } = await connect(t, origin, anna);
  await settled();
  assert.deepEqual(heard, { lists: [], changes: [] });
});
