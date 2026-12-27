import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { contentSecurityPolicy } from '../../src/app/content-security-policy';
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

test('After five failed attempts sign-in from that address is locked and is released again later.', async (t) => {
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

test('A sign-in resets the count, and simultaneous attempts do not bypass the lock.', async (t) => {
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

test('A password with more than 128 characters is rejected at the login.', async (t) => {
  const { installation: { sql }, attempt } = await start(t);
  const use = async (secret: string) => {
    await sql(`UPDATE accounts SET password_hash = '${await hashPassword(secret)}' WHERE nickname = 'Admin'`);
    return attempt('Admin', secret);
  };
  assert.equal(await use('a'.repeat(128)), '/account');
  // Refused although it is the stored one: it is not even compared.
  assert.equal(await use('a'.repeat(129)), invalid);
});

test('The chat accepts only a limited number of messages per account.', async (t) => {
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

test('Many nicknames from one address are locked after 20 failed attempts per minute, sign-ins do not count.', async (t) => {
  const { origin, attempt, advance } = await start(t);
  for (let count = 0; count < 19; count++) assert.equal(await attempt(`Geist-${count}`, 'falsch'), invalid);
  for (let count = 0; count < 3; count++) assert.equal(await attempt('Admin', password), '/account');
  assert.equal(await attempt('Geist-19', 'falsch'), invalid);

  assert.equal(await attempt('Geist-20', 'falsch'), throttled);
  assert.equal(await attempt('Admin', password), throttled);
  assert.equal(await loginFrom(origin, '127.0.0.2', 'Admin', password), '/account');

  await advance(minutes(1));
  assert.equal(await attempt('Admin', password), '/account');
});

test('During many parallel failed attempts a valid sign-in does not wait behind all of them.', async (t) => {
  const { origin, attempt } = await start(t);
  const login = async () => assert.equal(await loginFrom(origin, '127.0.0.2', 'Admin', password), '/account');
  // Compiling and first connections do not count.
  await login();

  // Counted in answers instead of milliseconds, which depend on what else the machine is doing.
  let checked = 0;
  let refused = 0;
  let resolve = () => {};
  const allRefused = new Promise<void>((done) => { resolve = done; });
  const flood = Array.from({ length: 48 }, async (_, index) => {
    const location = await attempt(`Flut-${index}`, 'falsch');
    if (location === invalid) checked++;
    else if (++refused === 28) resolve();
    return location;
  });
  // The limit answers these at once, so by now the other 20 are waiting for their password check.
  await allRefused;
  const before = checked;
  await login();
  const overtaken = checked - before;
  const results = await Promise.all(flood);
  const measured = `${before} of 20 failed logins were checked before the valid one was sent, ${overtaken} more until it was answered`;
  t.diagnostic(measured);
  assert.ok(before <= 8, `The flood was over too soon to say anything: ${measured}`);
  // With turns by address about three checks come first, without them all that are still waiting.
  assert.ok(overtaken <= 8, measured);
  assert.equal(results.filter((location) => location === invalid).length, 20);
  assert.equal(results.filter((location) => location === throttled).length, 28);
});

test('Changing the password checks the current password with the same counter as the sign-in.', async (t) => {
  const { origin, installation: { sql }, request, login, attempt, advance } = await start(t);
  const cookie = (await login('Admin', password)).headers.getSetCookie()[0]!.split(';')[0]!;
  const change = async (currentPassword: string, language = 'de') => {
    const response = await request('/account/password', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: origin, 'Accept-Language': language },
      body: new URLSearchParams({ currentPassword, newPassword: 'Neues-Passwort-1' }),
    });
    return { status: response.status, ...(await response.json() as { error?: string }) };
  };
  const hash = () => sql("SELECT password_hash FROM accounts WHERE nickname = 'Admin'");
  const before = await hash();

  // Too long for any account: refused without a check and without counting.
  for (let count = 0; count < 6; count++) assert.equal((await change('a'.repeat(129))).status, 403);
  for (let count = 0; count < 5; count++) assert.equal((await change(`falsch-${count}`)).status, 403);
  const blocked = await change(password);
  assert.equal(blocked.status, 429);
  assert.match(blocked.error!, /Zu viele Fehlversuche\. Warte bis zu 5 Minuten/);
  assert.match((await change(password, 'en')).error!, /Too many failed attempts/);
  assert.equal(await hash(), before);
  assert.equal(await attempt('Admin', password), throttled);

  await advance(minutes(5));
  assert.equal((await change(password)).status, 200);
  assert.notEqual(await hash(), before);
});

test('Comments are limited per account.', async (t) => {
  const { origin, installation: { sql }, request, login, advance } = await start(t);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Anna', 'Anna', 'Arndt', '${await hashPassword(password)}');
    INSERT INTO announcements (author_id, title, body) SELECT initial_admin_id, 'Pizza', 'Text' FROM installation;
  `);
  const id = await sql('SELECT id FROM announcements');
  const commenter = async (nickname: string) => {
    const cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    return async (body: string) => {
      const response = await request(`/announcements/${id}/comments`, {
        method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams({ body }),
      });
      return { status: response.status, ...(await response.json() as { error?: string }) };
    };
  };
  const admin = await commenter('Admin');
  const anna = await commenter('Anna');

  const results = await Promise.all(Array.from({ length: 32 }, (_, index) => admin(`Nummer ${index}`)));
  assert.equal(results.filter((result) => result.status === 200).length, 30);
  assert.equal(results.filter((result) => result.status === 429).length, 2);
  assert.match(results.find((result) => result.status === 429)!.error!, /Du kommentierst zu schnell/);
  assert.equal(await sql('SELECT count(*) FROM announcement_comments'), '30');
  assert.equal((await anna('Ich darf')).status, 200);

  await advance(minutes(1));
  assert.equal((await admin('Wieder frei')).status, 200);
});

test('Responses forbid embedding, content type sniffing and, except for the nonce, every script.', async (t) => {
  const { origin, request } = await start(t);
  const nonces = new Set<string>();
  // A page, an unknown address and a refused API request pass the proxy and get a nonce of their own.
  for (const response of [
    await request('/'),
    await request('/'),
    await request('/gibt-es-nicht'),
    await request('/logout', { method: 'POST', headers: { Origin: 'https://example.test' } }),
    // What a client sends as its own policy is replaced.
    await request('/', { headers: { 'Content-Security-Policy': "script-src 'nonce-fremd'" } }),
  ]) {
    const policy = response.headers.get('content-security-policy')!;
    const nonce = policy.match(/'nonce-([A-Za-z0-9+/]+=*)'/)![1]!;
    nonces.add(nonce);
    // Exactly one policy: a second header would be joined to this value.
    assert.equal(policy, contentSecurityPolicy(nonce, false), response.url);
    const scripts = (await response.text()).match(/<script\b[^>]*>/g) ?? [];
    for (const script of scripts) assert.ok(script.includes(`nonce="${nonce}"`), script);
    assert.equal(scripts.length > 0, response.headers.get('content-type')?.startsWith('text/html') ?? false, response.url);
    assertFixedHeaders(response);
  }
  assert.equal(nonces.size, 5);

  // A static file and a request with a body skip the proxy and may not run or load anything.
  for (const response of [
    await request('/fonts/Inter-latin.woff2'),
    await request('/login', { method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ nickname: 'x', password: 'y' }) }),
  ]) {
    assert.equal(response.headers.get('content-security-policy'),
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", response.url);
    assertFixedHeaders(response);
  }
});

function assertFixedHeaders(response: Response) {
  assert.equal(response.headers.get('x-frame-options'), 'DENY', response.url);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff', response.url);
  assert.equal(response.headers.get('x-powered-by'), null, response.url);
}
