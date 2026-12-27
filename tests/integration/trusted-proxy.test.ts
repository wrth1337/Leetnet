import assert from 'node:assert/strict';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { startInstalledWebApp, webAppStartFailure } from '../fixtures/web-app';

const password = 'Startpasswort-123';
const invalid = '/?login=invalid-credentials#login';
const throttled = '/?login=throttled#login';
// The proxy of the tests is a second address of this machine.
const proxy = '127.0.0.2';

async function start(t: Parameters<typeof startInstalledWebApp>[0]) {
  const app = await startInstalledWebApp(t, password, { env: { LEETNET_TRUSTED_PROXIES: proxy } });
  const { host } = new URL(app.origin);
  const loginVia = (localAddress: string, headers: Record<string, string>, secret = password) => {
    const body = new URLSearchParams({ nickname: 'Admin', password: secret }).toString();
    return new Promise<{ status?: number; headers: IncomingHttpHeaders }>((resolve, reject) => {
      const request = httpRequest(new URL('/login', app.origin), {
        method: 'POST', localAddress,
        headers: {
          Origin: app.origin, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), ...headers,
        },
      }, (response) => {
        response.resume();
        resolve({ status: response.statusCode, headers: response.headers });
      });
      request.once('error', reject);
      request.end(body);
    });
  };
  return { ...app, host, loginVia };
}

test('Behind a trusted proxy, failed attempts of one client do not lock the others.', async (t) => {
  const { loginVia } = await start(t);
  const attempt = async (chain: string, secret?: string) =>
    (await loginVia(proxy, { 'X-Forwarded-For': chain }, secret)).headers.location;

  for (let count = 0; count < 5; count++) assert.equal(await attempt('192.168.1.20', 'falsch'), invalid);
  assert.equal(await attempt('192.168.1.20'), throttled);
  // A made up address in front of the one the proxy appended does not lift the block.
  assert.equal(await attempt('192.168.1.99, 192.168.1.20'), throttled);
  assert.equal(await attempt('192.168.1.21'), '/account');

  // From anywhere else the header is ignored: every made up client counts as the same address.
  for (let count = 0; count < 5; count++) {
    assert.equal((await loginVia('127.0.0.3', { 'X-Forwarded-For': `10.0.0.${count}` }, 'falsch')).headers.location, invalid);
  }
  assert.equal((await loginVia('127.0.0.3', { 'X-Forwarded-For': '10.0.0.9' })).headers.location, throttled);
});

test('The protocol of the proxy decides about the origin, the cookie and the live connection.', async (t) => {
  const { origin, host, loginVia } = await start(t);
  const secureOrigin = `https://${host}`;
  const claimed = { Origin: secureOrigin, 'X-Forwarded-Proto': 'https' };

  const signedIn = await loginVia(proxy, claimed);
  assert.equal(signedIn.headers.location, '/account');
  const cookie = signedIn.headers['set-cookie']![0]!;
  assert.match(cookie, /; Secure/i);
  // The same headers from a client are not believed.
  assert.equal((await loginVia('127.0.0.1', claimed)).status, 403);
  assert.doesNotMatch((await loginVia('127.0.0.1', { 'X-Forwarded-Proto': 'https' })).headers['set-cookie']![0]!, /; Secure/i);

  const connect = (localAddress: string) => {
    const socket = io(origin, {
      transports: ['websocket'], reconnection: false, forceNew: true, localAddress,
      extraHeaders: { ...claimed, Cookie: cookie.split(';')[0]! },
    } as Parameters<typeof io>[1]);
    t.after(() => socket.disconnect());
    return new Promise<string>((resolve) => {
      socket.once('connect', () => resolve('connected'));
      socket.once('connect_error', () => resolve('refused'));
    });
  };
  assert.equal(await connect(proxy), 'connected');
  assert.equal(await connect('127.0.0.1'), 'refused');
});

// Over HTTPS the session has a cookie of its own, which plain HTTP could not replace once HTTPS is switched off.
test('Over HTTPS the session cookie is bound to HTTPS, and signing out removes it.', async (t) => {
  const { origin, host, login, loginVia } = await start(t);
  const claimed = { Origin: `https://${host}`, 'X-Forwarded-Proto': 'https' };
  const [secure] = (await loginVia(proxy, claimed)).headers['set-cookie']!;
  assert.match(secure!, /^__Host-leetnet_session=[^;]+;.*Path=\/;.*; Secure/i);
  const [plain] = (await login('Admin', password)).headers.getSetCookie();
  assert.match(plain!, /^leetnet_session=/);
  // Signing in over HTTPS removes the cookie from before.
  const again = await loginVia(proxy, { ...claimed, Cookie: plain!.split(';')[0]! });
  assert.ok(again.headers['set-cookie']!.some((cookie) => /^leetnet_session=;.*Max-Age=0/i.test(cookie)));

  const signedOut = (cookie: string) => new Promise<{ status?: number; cookies: string[] }>((resolve, reject) => {
    const request = httpRequest(new URL('/logout', origin), {
      method: 'POST', localAddress: proxy, headers: { ...claimed, Cookie: cookie },
    }, (response) => {
      response.resume();
      resolve({ status: response.statusCode, cookies: response.headers['set-cookie'] ?? [] });
    });
    request.once('error', reject);
    request.end();
  });
  const account = async (cookie: string) => (await fetch(new URL('/account', origin), {
    headers: { Cookie: cookie }, redirect: 'manual',
  })).status;
  const [secureValue, plainValue] = [secure!.split(';')[0]!, plain!.split(';')[0]!];
  // A session from before HTTPS was switched on keeps working under its old name.
  assert.equal(await account(plainValue), 200);
  assert.equal(await account(secureValue), 200);

  const answer = await signedOut(`${plainValue}; ${secureValue}`);
  assert.equal(answer.status, 303);
  assert.equal(answer.cookies.filter((cookie) => /^(__Host-)?leetnet_session=;.*Max-Age=0/i.test(cookie)).length, 2);
  // The HTTPS cookie comes first, so its session is the one that ended.
  assert.notEqual(await account(secureValue), 200);
});

test('An invalid list of proxies stops the start.', async (t) => {
  const { code, output } = await webAppStartFailure(t, { LEETNET_TRUSTED_PROXIES: 'proxy.lan' });
  assert.notEqual(code, 0);
  assert.match(output, /Invalid LEETNET_TRUSTED_PROXIES: "proxy\.lan"/);
});
