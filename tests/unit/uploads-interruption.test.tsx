import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startUploads, useUploads } from '../../src/ui/files/uploads';
import { renderInDom } from '../fixtures/dom';

const answers = [
  ['the session ended', 401, undefined, 'interrupted'],
  ['files are switched off', 403, 'feature-off', 'interrupted'],
  ['the request timed out', 408, undefined, 'interrupted'],
  ['requests are throttled', 429, undefined, 'interrupted'],
  ['the file is refused', 403, 'forbidden', 'rejected'],
] as const;

function Statuses() {
  return <output>{useUploads().uploads.map((upload) => `${upload.name}:${upload.status}`).join(' ')}</output>;
}

test('An upload keeps its server session when the refusal is not about the file.', async (t) => {
  const dom = await renderInDom(t, <Statuses />);
  const { act } = await import('react');
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  for (const [when, status, reason, expected] of answers) {
    const discarded: string[] = [];
    globalThis.fetch = async (input, init) => {
      if (init?.method === 'DELETE') discarded.push(String(input));
      return init?.method === 'PATCH'
        ? Response.json({ error: 'refused', reason }, { status })
        : Response.json({ id: 'session', receivedBytes: 0, chunkBytes: 10 });
    };
    await act(async () => {
      startUploads({ id: '1', name: 'Patches' }, [new File(['content'], `${status}-${reason}.txt`)]);
    });
    assert.ok(dom.document.body.textContent!.includes(`${status}-${reason}.txt:${expected}`), when);
    assert.equal(discarded.length, expected === 'rejected' ? 1 : 0, when);
  }
});
