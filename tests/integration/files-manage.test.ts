import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { setUpFiles } from '../fixtures/files-app';

const megabyte = 1024 * 1024;

// "Patches": Olga (Orga) uploads, Tina (Zuschauer) downloads, Nora has no group. "Material": only Orga downloads.
test('Files are renamed, moved and deleted according to the permissions of their category.', async (t) => {
  const app = await setUpFiles(t);
  const { sql, request, origin, filesDir, categoryId, cookieOf, as, upload } = app;
  await sql(`
    INSERT INTO file_categories (name) VALUES ('Material');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'download' FROM file_categories c, groups g WHERE c.name = 'Material' AND g.name = 'Orga';
  `);
  const materialId = await sql("SELECT id FROM file_categories WHERE name = 'Material'");
  const olga = await as('Olga');
  const own = await upload(olga, 'von-olga.zip', Buffer.from('olga'));
  const foreign = await upload(await as('Admin', 'Admin-Test-123'), 'vom-admin.zip', Buffer.from('admin'));
  const cookies = {
    Admin: await cookieOf('Admin', 'Admin-Test-123'), Olga: await cookieOf('Olga'),
    Tina: await cookieOf('Tina'), Nora: await cookieOf('Nora'),
  };
  type Name = keyof typeof cookies;

  const manage = (nickname: Name, fileId: string, fields: Record<string, string>, from = origin) =>
    request(`/files/${fileId}/manage`, {
      method: 'POST', headers: { Cookie: cookies[nickname], Origin: from }, body: new URLSearchParams(fields),
    });
  const answerOf = async (response: Response) => [response.status, await response.json()] as const;
  const nameOf = (fileId: string) => sql(`SELECT name FROM files WHERE id = ${fileId}`);

  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: cookies.Tina, Origin: origin }, reconnection: false });
  t.after(() => socket.disconnect());
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  const nextChange = () => new Promise<unknown>((resolve) => socket.once('files:changed', resolve));

  await t.test("Other people's files stay unchanged, invisible ones look unknown.", async () => {
    for (const intent of ['rename', 'delete']) {
      const fields = { intent, name: 'neu.zip' };
      assert.equal((await manage('Olga', foreign.id, fields)).status, 403, `Uploader, ${intent} foreign`);
      assert.equal((await manage('Tina', own.id, fields)).status, 403, `download only, ${intent}`);
      assert.equal((await manage('Nora', own.id, fields)).status, 404, `no grant, ${intent}`);
      assert.equal((await manage('Admin', '999999', fields)).status, 404, `unknown file, ${intent}`);
      assert.equal((await manage('Olga', own.id, fields, 'http://foreign.example')).status, 403, 'foreign origin');
    }
    assert.equal(await sql('SELECT string_agg(name, \',\' ORDER BY id) FROM files'), 'von-olga.zip,vom-admin.zip');
  });

  await t.test("The uploader renames their own files, others' only the admin.", async () => {
    const changed = nextChange();
    assert.deepEqual(await answerOf(await manage('Olga', own.id, { intent: 'rename', name: '  Neu (1).zip ' })), [200, { result: 'saved' }]);
    assert.deepEqual(await changed, {});
    assert.equal(await nameOf(own.id), 'Neu (1).zip');
    for (const name of ['', '   ', 'a/b', 'a\\b', 'x'.repeat(256)]) {
      assert.equal((await manage('Olga', own.id, { intent: 'rename', name })).status, 422, JSON.stringify(name));
    }
    assert.equal((await manage('Admin', own.id, { intent: 'rename', name: 'Admin.zip' })).status, 200);
    assert.equal(await nameOf(own.id), 'Admin.zip');
  });

  await t.test('Only admins move and see whose permissions change.', async () => {
    for (const nickname of ['Olga', 'Tina', 'Nora'] as const) {
      assert.equal((await manage(nickname, own.id, { intent: 'move', categoryId: materialId })).status, 403, nickname);
      assert.equal((await request(`/files/${own.id}/manage`, { headers: { Cookie: cookies[nickname] } })).status, 403, nickname);
    }
    const targets = await request(`/files/${own.id}/manage`, { headers: { Cookie: cookies.Admin } });
    const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
    const watchers = await sql("SELECT id FROM groups WHERE name = 'Zuschauer'");
    assert.deepEqual(await targets.json(), {
      targets: [{
        id: materialId, name: 'Material',
        changes: [
          { groupId: orga, group: 'Orga', color: 'neutral', from: 'upload', to: 'download' },
          { groupId: watchers, group: 'Zuschauer', color: 'neutral', from: 'download', to: 'none' },
        ],
      }],
    });
    assert.equal((await manage('Admin', own.id, { intent: 'move', categoryId: '999999' })).status, 404);
    assert.equal((await manage('Admin', own.id, { intent: 'move', categoryId: 'x' })).status, 422);

    const download = () => request(own.url, { headers: { Cookie: cookies.Tina } });
    assert.equal((await download()).status, 200);
    const changed = nextChange();
    assert.equal((await manage('Admin', own.id, { intent: 'move', categoryId: materialId })).status, 200);
    await changed;
    assert.equal(await sql(`SELECT category_id FROM files WHERE id = ${own.id}`), materialId);
    assert.equal((await download()).status, 404);
    assert.equal((await request(own.url, { headers: { Cookie: cookies.Olga } })).status, 200);
    assert.equal((await manage('Admin', own.id, { intent: 'move', categoryId })).status, 200);
  });

  await t.test('Deleting removes the catalogue entry and content, for the uploader even without upload permission.', async () => {
    // Olga keeps only the download right and with it the rights on her own file.
    await sql(`UPDATE file_category_grants SET access = 'download' WHERE category_id = ${categoryId}`);
    const storageKey = await sql(`SELECT storage_key FROM files WHERE id = ${own.id}`);
    const changed = nextChange();
    assert.deepEqual(await answerOf(await manage('Olga', own.id, { intent: 'delete' })), [200, { result: 'deleted' }]);
    await changed;
    assert.equal(await nameOf(own.id), '');
    assert.ok(!(await readdir(join(filesDir, 'content'))).includes(storageKey));
    assert.equal((await request(own.url, { headers: { Cookie: cookies.Olga } })).status, 404);
    assert.equal((await manage('Olga', own.id, { intent: 'delete' })).status, 404, 'a second time');
    assert.equal((await manage('Admin', foreign.id, { intent: 'delete' })).status, 200);
    assert.equal(await sql('SELECT count(*) FROM files'), '0');
    assert.deepEqual(await readdir(join(filesDir, 'content')), []);
  });
});

test('When a file is deleted, its running download is aborted; others continue.', async (t) => {
  const { sql, request, origin, output, cookieOf, as, upload } = await setUpFiles(t, { LEETNET_UPLOAD_CHUNK_MB: '16' });
  const olga = await as('Olga');
  // Larger than what sockets buffer, so the transfer is still running when the file goes.
  const content = randomBytes(48 * megabyte);
  const deleted = await upload(olga, 'weg.zip', content);
  const kept = await upload(olga, 'bleibt.zip', content);
  const cookie = await cookieOf('Olga');
  // A response that waits to be read; `ended` tells whether all of it arrived.
  const start = (url: string) => new Promise<{ read: () => Promise<{ complete: boolean; bytes: number }> }>((resolve, reject) => {
    get(`${origin}${url}`, { headers: { Cookie: cookie } }, (response) => {
      assert.equal(response.statusCode, 200);
      response.pause();
      resolve({
        read: () => new Promise((done) => {
          let bytes = 0;
          response.on('data', (chunk: Buffer) => { bytes += chunk.length; });
          response.on('error', () => {});
          response.on('close', () => done({ complete: response.complete, bytes }));
          response.resume();
        }),
      });
    }).on('error', reject);
  });
  const going = await start(deleted.url);
  const other = await start(kept.url);

  const removed = await request(`/files/${deleted.id}/manage`, {
    method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams({ intent: 'delete' }),
  });
  assert.equal(removed.status, 200);

  const broken = await going.read();
  assert.equal(broken.complete, false);
  assert.ok(broken.bytes < content.length, `${broken.bytes} of ${content.length} bytes arrived`);
  assert.deepEqual(await other.read(), { complete: true, bytes: content.length });
  assert.equal(await sql('SELECT name FROM files'), 'bleibt.zip');
  assert.doesNotMatch(output(), /A download broke off|Request failed/);
});
