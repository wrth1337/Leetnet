// Sign-outs, withdrawn rights and deletions that arrive while a download request is still looking things up. The
// real entry cannot be stopped at that moment, so the registry of running downloads is driven directly.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { test, type TestContext } from 'node:test';
import {
  countRunning, endAccountDownloads, endDownloads, endSessionDownloads, openDownloads, trackDownload,
} from '../../src/server/files/running-downloads';

const session = Buffer.from('session-of-tina');
const limits = { bandwidthMb: 80, maxPerAccount: 2, freeBelowMb: 50 };

function request(t: TestContext) {
  const response = Object.assign(new EventEmitter(), {
    writableFinished: false,
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
  });
  const download = trackDownload({ fileId: '7', token: 'token', tokenHash: session }, response as unknown as ServerResponse);
  t.after(() => download.done());
  return { download, response };
}

// Looks up three answers in a row and runs `meanwhile` during each look.
async function lookUp(download: ReturnType<typeof request>['download'], meanwhile: (look: number) => unknown) {
  let looks = 0;
  const discarded: number[] = [];
  const result = await download.lookUp(async () => {
    looks += 1;
    meanwhile(looks);
    return looks;
  }, async (outdated) => discarded.push(outdated));
  return { result, looks, discarded };
}

test('If something changes during the request, it is looked up again.', async (t) => {
  const changes = {
    'sign-out': () => endSessionDownloads(session),
    'end of the account': () => endAccountDownloads('3'),
    deletion: () => endDownloads('7'),
    'rights check': () => openDownloads().forEach((open) => open.end()),
  };
  for (const [name, change] of Object.entries(changes)) {
    const { download, response } = request(t);
    assert.deepEqual(await lookUp(download, (look) => look === 1 && change()), { result: 2, looks: 2, discarded: [1] }, name);
    assert.equal(response.destroyed, false, name);
    download.done();
  }
});

test('Other sessions and files do not trigger a new lookup.', async (t) => {
  const { download } = request(t);
  const result = await lookUp(download, () => {
    endSessionDownloads(Buffer.from('another-session'));
    endDownloads('8');
  });
  assert.deepEqual(result, { result: 1, looks: 1, discarded: [] });
});

test('Whoever may no longer load anything on the second lookup gets nothing.', async (t) => {
  const { download } = request(t);
  let looks = 0;
  const result = await download.lookUp(async () => {
    looks += 1;
    if (looks > 1) return null;
    endSessionDownloads(session);
    return 'allowed before';
  }, async () => undefined);
  assert.equal(result, null);
});

test('If something changes three times in a row, the request counts as not yet decidable.', async (t) => {
  const { download } = request(t);
  assert.deepEqual(await lookUp(download, () => endDownloads('7')), { result: 'changing', looks: 3, discarded: [1, 2, 3] });
});

test('If the client goes away during the lookup, nothing is sent.', async (t) => {
  const { download, response } = request(t);
  assert.deepEqual(await lookUp(download, () => response.emit('close')), { result: null, looks: 1, discarded: [1] });
  assert.equal(download.ended, true);
});

test('Once the response has started, the end of the session aborts it and releases the slot.', async (t) => {
  const { download, response } = request(t);
  const started = download.start(
    { accountId: '3', nickname: 'Tina', fileName: 'Spiel.zip', totalBytes: 60_000_000, counted: true }, limits,
  );
  assert.equal(started, 'started');
  assert.equal(countRunning('3'), 1);
  endSessionDownloads(session);
  assert.equal(response.destroyed, true);
  assert.equal(download.ended, true);
  assert.equal(countRunning('3'), 0);
});
