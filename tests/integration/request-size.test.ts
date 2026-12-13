import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { test } from 'node:test';
import { peakMemory, setUpFiles } from '../fixtures/files-app';

const kilobyte = 1024;
const megabyte = 1024 * 1024;

// Sends a request byte by byte, so that the answer can be read although the body was never accepted. A body
// without `declared` goes out chunked until the server closes or `send` bytes are written.
function rawRequest(origin: string, path: string, { method = 'POST', headers = {}, declared, send = 0 }: {
  method?: string; headers?: Record<string, string>; declared?: number; send?: number;
}) {
  const { hostname, port } = new URL(origin);
  return new Promise<{ response: string; sent: number }>((resolve, reject) => {
    const socket = connect(Number(port), hostname);
    const chunk = Buffer.alloc(64 * kilobyte, 'a');
    let response = '';
    let sent = 0;
    const timer = setTimeout(() => { socket.destroy(); reject(new Error(`The connection stayed open: ${response}`)); }, 20_000);
    const write = () => {
      // Stops as soon as the server answers: it does not take the rest.
      if (response || socket.destroyed || sent >= send) return;
      sent += chunk.length;
      socket.write(`${chunk.length.toString(16)}\r\n`);
      socket.write(chunk);
      if (socket.write('\r\n')) setImmediate(write);
      else socket.once('drain', write);
    };
    socket.on('connect', () => {
      const lines = Object.entries({
        Host: `${hostname}:${port}`,
        Origin: origin,
        ...headers,
        ...(declared === undefined ? { 'Transfer-Encoding': 'chunked' } : { 'Content-Length': String(declared) }),
      }).map(([name, value]) => `${name}: ${value}\r\n`).join('');
      socket.write(`${method} ${path} HTTP/1.1\r\n${lines}\r\n`);
      write();
    });
    socket.on('data', (data) => { response += data.toString(); });
    // A reset while still writing is expected; what counts is the answer read before.
    socket.on('error', () => {});
    socket.on('close', () => {
      clearTimeout(timer);
      resolve({ response, sent });
    });
  });
}

const form = { 'Content-Type': 'application/x-www-form-urlencoded' };

test('Zu große Anfragen werden mit 413 abgewiesen, ohne im Speicher zu landen.', async (t) => {
  const app = await setUpFiles(t);
  const { origin, request, login, cookieOf, as, pid, output } = app;

  // Warm up, so that compiling the routes does not count.
  assert.equal((await login('nobody', 'wrong-password')).status, 303);
  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const olga = await as('Olga');
  const created = await olga.create('Gross.zip', 3 * megabyte);
  const { id } = await created.json() as { id: string };

  const refused = (response: string) => {
    assert.match(response, /^HTTP\/1\.1 413 /);
    assert.match(response, /\r\nConnection: close\r\n/i);
  };

  await t.test('Angekündigte und gestreamte Bodys an der Anmeldung.', async () => {
    // Resetting the peak to the current size leaves only what the requests add.
    await writeFile(`/proc/${pid()}/clear_refs`, '5');
    const before = await peakMemory(pid());
    refused((await rawRequest(origin, '/login', { headers: form, declared: 200 * megabyte })).response);
    const streamed = await rawRequest(origin, '/login', { headers: form, send: 200 * megabyte });
    refused(streamed.response);
    assert.ok(streamed.sent < 20 * megabyte, `${streamed.sent} bytes were taken`);
    const grown = (await peakMemory(pid())) - before;
    assert.ok(grown < 50 * megabyte, `Memory grew by ${Math.round(grown / megabyte)} MB`);
  });

  await t.test('Angemeldeter Einstieg und Upload-Abschnitt.', async () => {
    refused((await rawRequest(origin, '/admin/api/party-name', { headers: { ...form, Cookie: admin }, declared: 2 * megabyte })).response);
    refused((await rawRequest(origin, '/admin/api/party-name', { headers: { ...form, Cookie: admin }, send: 4 * megabyte })).response);
    refused((await rawRequest(origin, `/files/uploads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream', 'Upload-Offset': '0', Cookie: admin },
      declared: 2 * megabyte,
    })).response);
    const status = await (await olga.send(`/files/uploads/${id}`)).json() as { receivedBytes: number };
    assert.equal(status.receivedBytes, 0);
  });

  await t.test('Knapp unter der Grenze wird normal verarbeitet.', async () => {
    const signedIn = await request('/login', {
      method: 'POST',
      headers: { Origin: origin },
      body: new URLSearchParams({ nickname: 'Admin', password: 'Admin-Test-123', padding: 'a'.repeat(63 * kilobyte) }),
    });
    assert.equal(signedIn.status, 303);
    assert.ok(signedIn.headers.getSetCookie().length > 0, 'No session');
    const sent = await olga.chunk(id, 0, randomBytes(megabyte));
    assert.equal(sent.status, 200, await sent.clone().text());
  });

  assert.match(output(), /Refused a request body over 65536 bytes: POST \/login/);
});
