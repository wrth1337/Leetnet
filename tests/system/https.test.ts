import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { checkServerIdentity, type PeerCertificate } from 'node:tls';
import type { Page } from 'playwright';
import { launchChromium, type TestBrowser } from '../fixtures/browser';
import { isolatedInstallation } from '../fixtures/installation';
import { interactive } from '../fixtures/user-menu';

const password = 'Startpasswort-123';

// One port for HTTPS first and HTTP afterwards, as on a real server.
const freePort = () => new Promise<number>((resolve) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address() as AddressInfo;
    server.close(() => resolve(port));
  });
});

type Answer = { status: number; headers: IncomingHttpHeaders; body: string; fingerprint?: string };

function send(secure: boolean, options: RequestOptions, body?: string) {
  return new Promise<Answer>((resolve, reject) => {
    const request = (secure ? httpsRequest : httpRequest)({ host: '127.0.0.1', timeout: 10_000, agent: false, ...options }, (response) => {
      const socket = response.socket as { getPeerCertificate?: () => PeerCertificate };
      const fingerprint = socket.getPeerCertificate?.().fingerprint256;
      let text = '';
      response.setEncoding('utf8').on('data', (chunk: string) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body: text, fingerprint }));
    });
    request.on('timeout', () => request.destroy(new Error('No answer in time.')));
    request.once('error', reject);
    request.end(body);
  });
}

async function eventually<Value>(what: () => Promise<Value>, ready: (value: Value) => boolean, explain: () => Promise<string>) {
  let last: unknown;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const value = await what();
      if (ready(value)) return value;
      last = value;
    } catch (error) {
      last = error;
    }
    await setTimeout(500);
  }
  throw new Error(`Not ready: ${String(last)}\n${await explain()}`);
}

async function signIn(page: Page, origin: string) {
  await page.goto(origin);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill(password);
  await Promise.all([page.waitForURL(`${origin}/account`), page.getByLabel('Passwort').press('Enter')]);
}

test('HTTPS with its own certificate: sign-in, chat and upload, the redirect from HTTP, and back to HTTP.', async (t) => {
  const port = await freePort();
  const installation = isolatedInstallation(t, { https: { port, names: 'leetnet.lan' } });
  await installation.build();
  const overrides = { LEETNET_UPLOAD_CHUNK_MB: '1', LEETNET_FILES_RESERVE_MB: '0' };
  await installation.compose(['up', '--pull', 'never', '--no-build', '-d'], overrides);
  const logs = async () => (await installation.compose(['logs', '--no-color', '--tail=60', 'web', 'proxy'])).stdout;
  const origin = `https://127.0.0.1:${port}`;

  // As a participant does after confirming the warning: the root certificate is downloaded over the untrusted line.
  const root = (await eventually(
    () => send(true, { port, path: '/leetnet-root.crt', rejectUnauthorized: false }), (answer) => answer.status === 200, logs,
  )).body;
  assert.match(root, /BEGIN CERTIFICATE/);
  // From here on, the certificate is checked against that root and nothing is ignored.
  const trusted = (path: string, extra: RequestOptions = {}, body?: string) => send(true, { port, path, ca: root, ...extra }, body);
  const home = await eventually(() => trusted('/'), (answer) => answer.status === 200, logs);
  assert.equal(home.headers['strict-transport-security'], undefined);
  assert.match(home.body, /href="\/https"/);
  await assert.rejects(trusted('/', { checkServerIdentity: (_, certificate) => checkServerIdentity('bank.example.com', certificate) }),
    { code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
  await trusted('/', { checkServerIdentity: (_, certificate) => checkServerIdentity('leetnet.lan', certificate) });

  // Plain HTTP on the same port is sent on, without browsers remembering it.
  const redirect = await send(false, { port, path: '/files?sort=name' });
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.location, `https://127.0.0.1:${port}/files?sort=name`);
  assert.equal(redirect.headers['cache-control'], 'no-store');
  assert.equal(redirect.headers['strict-transport-security'], undefined);

  const login = (nickname: string, secret: string, headers: Record<string, string> = {}) => {
    const body = new URLSearchParams({ nickname, password: secret }).toString();
    return trusted('/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), ...headers },
    }, body);
  };
  const signedIn = await login('Admin', password);
  assert.equal(signedIn.headers.location, '/account');
  assert.match(signedIn.headers['set-cookie']![0]!, /^__Host-leetnet_session=.*; Secure/i);

  await installation.sql("INSERT INTO file_categories (name) VALUES ('Patches')");
  const directory = await mkdtemp(join(tmpdir(), 'leetnet-https-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const content = randomBytes(3 * 1024 * 1024 + 1);
  await writeFile(join(directory, 'patch.bin'), content);

  // A name as participants use it. Chromium treats 127.0.0.1 as secure even over HTTP and would send it the
  // Secure cookie, which hides what happens once HTTPS is switched off.
  const browser: TestBrowser = await launchChromium({ args: ['--host-resolver-rules=MAP leetnet.lan 127.0.0.1'] });
  const site = `https://leetnet.lan:${port}`;
  t.after(() => browser.close());
  // Stands for "Advanced" and "Proceed" on the warning.
  const context = () => browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
  const sockets: string[] = [];
  const chatPage = async () => {
    const page = await (await context()).newPage();
    page.on('websocket', (socket) => sockets.push(socket.url()));
    await signIn(page, site);
    await page.goto(`${site}/chat`);
    await page.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).waitFor();
    return page;
  };
  const [first, second] = [await chatPage(), await chatPage()];
  await first.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).fill('Verschlüsselt angekommen');
  await first.getByRole('textbox', { name: 'Nachricht an #Allgemein' }).press('Enter');
  await second.getByRole('log', { name: 'Nachrichten in Allgemein' }).getByText('Verschlüsselt angekommen').waitFor();
  assert.ok(sockets.length >= 2 && sockets.every((url) => url.startsWith(`wss://leetnet.lan:${port}/`)), sockets.join());

  await first.goto(`${site}/files`);
  await first.getByRole('link', { name: /Patches/ }).first().press('Enter');
  const list = first.getByRole('region', { name: 'Dateiliste' });
  const chooser = first.waitForEvent('filechooser');
  await (await interactive(list.getByRole('button', { name: 'Hochladen' }).first())).press('Enter');
  await (await chooser).setFiles(join(directory, 'patch.bin'));
  const link = list.getByRole('link', { name: 'Herunterladen: patch.bin' });
  await link.waitFor();
  const [download] = await Promise.all([first.waitForEvent('download'), link.press('Enter')]);
  const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
  assert.equal(sha256(await readFile(await download.path())), sha256(content));

  // A made up address does not count: the proxy writes the real one, so the attempts add up.
  for (let count = 0; count < 5; count++) await login('Niemand', 'falsch-falsch', { 'X-Forwarded-For': `10.1.1.${count}` });
  assert.equal((await login('Niemand', 'falsch-falsch', { 'X-Forwarded-For': '10.1.1.99' })).headers.location, '/?login=throttled#login');

  // The certificate stays over a restart, and a recreated web app is found again.
  await installation.compose(['restart', 'proxy']);
  const restarted = await eventually(() => trusted('/'), (answer) => answer.status === 200, logs);
  assert.equal(restarted.fingerprint, home.fingerprint);
  await installation.compose(['up', '--pull', 'never', '--no-build', '-d', '--force-recreate', '--no-deps', 'web'], overrides);
  await eventually(() => trusted('/'), (answer) => answer.status === 200, logs);

  // Switched off: the same port speaks HTTP again, and the same browser can sign in.
  await installation.compose(['rm', '--stop', '--force', 'proxy']);
  await installation.compose(['up', '--pull', 'never', '--no-build', '-d', '--no-deps', 'web'],
    { ...overrides, LEETNET_HTTPS: 'off', LEETNET_WEB_PORT: String(port) });
  await eventually(() => send(false, { port, path: '/' }), (answer) => answer.status === 200, logs);
  await signIn(first, `http://leetnet.lan:${port}`);
  assert.equal(new URL(first.url()).protocol, 'http:');
});
