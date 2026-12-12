import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Startpasswort-123';
const invalid = '/?login=invalid-credentials#login';
const throttled = '/?login=throttled#login';
const minutes = (count: number) => count * 60_000;

async function start(t: Parameters<typeof startInstalledWebApp>[0]) {
  const app = await startInstalledWebApp(t, password);
  // The route exists in the test build only.
  const advance = async (ms: number) => {
    const response = await app.request('/test-clock', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ms }),
    });
    assert.equal(response.status, 204);
  };
  const attempt = async (nickname: string, secret: string) => (await app.login(nickname, secret)).headers.get('location');
  return { ...app, advance, attempt };
}

// A login from another address of this machine, as a second computer in the LAN would send it.
function loginFrom(origin: string, localAddress: string, nickname: string, secret: string) {
  const body = new URLSearchParams({ nickname, password: secret }).toString();
  return new Promise<string | undefined>((resolve, reject) => {
    const request = httpRequest(new URL('/login', origin), {
      method: 'POST', localAddress,
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, (response) => {
      response.resume();
      resolve(response.headers.location);
    });
    request.once('error', reject);
    request.end(body);
  });
}

test('Nach fünf Fehlversuchen ist die Anmeldung von dieser Adresse gesperrt und gibt sich später wieder frei.', async (t) => {
  const { origin, installation: { sql }, request, login, attempt, advance } = await start(t);
  for (let count = 0; count < 5; count++) assert.equal(await attempt('Admin', 'falsch'), invalid);

  const blocked = await login('Admin', password);
  assert.equal(blocked.headers.get('location'), throttled);
  assert.equal(blocked.headers.get('set-cookie'), null);
  assert.equal(await sql('SELECT count(*) FROM sessions'), '0');
  assert.match(await (await request(throttled)).text(), /Zu viele Fehlversuche\. Warte bis zu 5 Minuten/);

  // Another spelling of the same account and a made up address header do not lift the block.
  assert.equal(await attempt('ADMIN', password), throttled);
  const spoofed = await request('/login', {
    method: 'POST',
    headers: { Origin: origin, 'X-Forwarded-For': '10.0.0.9', 'X-Leetnet-Client-Address': '10.0.0.9' },
    body: new URLSearchParams({ nickname: 'Admin', password }),
  });
  assert.equal(spoofed.headers.get('location'), throttled);
  // The account stays usable from elsewhere, and other names stay usable here.
  assert.equal(await loginFrom(origin, '127.0.0.2', 'Admin', password), '/account');
  assert.equal(await attempt('Niemand', 'falsch'), invalid);

  // Refused attempts have not extended the block.
  await advance(minutes(4));
  assert.equal(await attempt('Admin', password), throttled);
  await advance(minutes(1));
  assert.equal(await attempt('Admin', password), '/account');
});

test('Eine Anmeldung setzt die Zählung zurück, und gleichzeitige Versuche umgehen die Sperre nicht.', async (t) => {
  const { attempt } = await start(t);
  for (let round = 0; round < 2; round++) {
    for (let count = 0; count < 4; count++) assert.equal(await attempt('Admin', 'falsch'), invalid);
    assert.equal(await attempt('Admin', password), '/account');
  }

  // Unknown names are limited like existing ones.
  const burst = await Promise.all(Array.from({ length: 12 }, () => attempt('Niemand', 'falsch')));
  assert.equal(burst.filter((location) => location === invalid).length, 5);
  assert.equal(burst.filter((location) => location === throttled).length, 7);
});

test('Ein Passwort mit mehr als 128 Zeichen wird am Login abgewiesen.', async (t) => {
  const { installation: { sql }, attempt } = await start(t);
  const use = async (secret: string) => {
    await sql(`UPDATE accounts SET password_hash = '${await hashPassword(secret)}' WHERE nickname = 'Admin'`);
    return attempt('Admin', secret);
  };
  assert.equal(await use('a'.repeat(128)), '/account');
  // Refused although it is the stored one: it is not even compared.
  assert.equal(await use('a'.repeat(129)), invalid);
});

test('Der Chat nimmt je Konto nur eine begrenzte Zahl von Nachrichten an.', async (t) => {
  const { origin, installation: { sql }, login, advance } = await start(t);
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Anna', 'Anna', 'Arndt', '${await hashPassword(password)}')`);
  const general = await sql('SELECT id FROM chat_rooms WHERE is_system');
  const connect = async (nickname: string) => {
    const cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
    t.after(() => socket.disconnect());
    return new Promise<Socket>((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  };
  const send = (socket: Socket, body: string) => socket.timeout(5_000).emitWithAck('chat:send', {
    chat: { kind: 'room', id: general }, clientMessageId: randomUUID(), body,
  }) as Promise<{ ok: boolean; error?: string }>;

  const first = await connect('Admin');
  const second = await connect('Admin');
  const anna = await connect('Anna');
  const results = await Promise.all(Array.from({ length: 20 }, (_, index) => send(index % 2 ? first : second, `Nummer ${index}`)));
  assert.ok(results.every((result) => result.ok), JSON.stringify(results));

  assert.deepEqual(await send(first, 'zu viel'), { ok: false, error: 'rate-limited' });
  assert.deepEqual(await send(second, 'zu viel'), { ok: false, error: 'rate-limited' });
  assert.equal((await send(anna, 'ich darf')).ok, true);
  assert.equal(await sql('SELECT count(*) FROM chat_messages'), '21');

  await advance(10_000);
  assert.equal((await send(first, 'wieder frei')).ok, true);
});

test('Antworten verbieten das Einbetten und das Raten des Inhaltstyps.', async (t) => {
  const { request } = await start(t);
  // A page, a refused API request, a static file and an unknown address.
  for (const response of [
    await request('/'),
    await request('/logout', { method: 'POST', headers: { Origin: 'https://example.test' } }),
    await request('/fonts/Inter-latin.woff2'),
    await request('/gibt-es-nicht'),
  ]) {
    assert.equal(response.headers.get('x-frame-options'), 'DENY', response.url);
    assert.equal(response.headers.get('content-security-policy'), "frame-ancestors 'none'", response.url);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', response.url);
    assert.equal(response.headers.get('x-powered-by'), null, response.url);
  }
});
