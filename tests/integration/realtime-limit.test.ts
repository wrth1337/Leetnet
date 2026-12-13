import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import { startInstalledWebApp } from '../fixtures/web-app';

function connect(t: TestContext, origin: string, cookie: string) {
  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookie, Origin: origin }, reconnection: false, forceNew: true });
  t.after(() => socket.disconnect());
  return new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

test('Eine Sitzung hält höchstens 10 Live-Verbindungen.', async (t) => {
  const { origin, login } = await startInstalledWebApp(t, 'Admin-Test-123');
  const cookieOf = async () => (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const cookie = await cookieOf();

  // In parallel: none of the handshakes may slip past the others.
  const attempts = await Promise.allSettled(Array.from({ length: 11 }, () => connect(t, origin, cookie)));
  const open = attempts.flatMap((attempt) => attempt.status === 'fulfilled' ? [attempt.value] : []);
  const refused = attempts.flatMap((attempt) => attempt.status === 'rejected' ? [(attempt.reason as Error).message] : []);
  assert.equal(open.length, 10);
  assert.deepEqual(refused, ['too-many-connections']);
  await assert.rejects(connect(t, origin, cookie), /too-many-connections/);

  // Another session of the same account has its own places.
  assert.equal((await connect(t, origin, await cookieOf())).connected, true);

  open[0]!.disconnect();
  // The server frees the place once it has seen the connection close.
  let replacement: Socket | undefined;
  for (let attempt = 0; !replacement && attempt < 50; attempt++) {
    replacement = await connect(t, origin, cookie).catch(() => sleep(100).then(() => undefined));
  }
  assert.equal(replacement?.connected, true);
  await assert.rejects(connect(t, origin, cookie), /too-many-connections/);
});
