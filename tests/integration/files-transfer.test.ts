import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmod, mkdtemp, open, readdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { peakMemory, setUpFiles } from '../fixtures/files-app';
import { databaseClient, webAppStartFailure } from '../fixtures/web-app';

const megabyte = 1024 * 1024;
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

async function waitFor(condition: () => Promise<boolean>, what: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`Timed out: ${what}`);
}

test('Files are stored in chunks and downloaded with the current grant.', async (t) => {
  const app = await setUpFiles(t);
  const { sql, request, origin, filesDir, cookieOf, as, upload } = app;
  const olga = await as('Olga');
  const tinaCookie = await cookieOf('Tina');
  const download = (url: string, cookie: string, headers: Record<string, string> = {}, method = 'GET') =>
    request(url, { method, headers: { Cookie: cookie, ...headers } });

  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: tinaCookie, Origin: origin }, reconnection: false });
  t.after(() => socket.disconnect());
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  const changed = new Promise<unknown>((resolve) => socket.once('files:changed', resolve));

  // Two files of the same display name, larger than one chunk.
  const first = randomBytes(2 * megabyte + 17);
  const second = randomBytes(megabyte + 5);
  const name = 'Größe "final" (1).zip';
  const files = [await upload(olga, name, first), await upload(olga, name, second)];
  assert.deepEqual(await changed, {});

  await t.test('Same display name, separate random storage keys.', async () => {
    const keys = (await sql('SELECT storage_key FROM files ORDER BY id')).split('\n');
    assert.equal(new Set(keys).size, 2);
    for (const key of keys) assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual((await readdir(join(filesDir, 'content'))).sort(), [...keys].sort());
    assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
    assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
    assert.equal(
      await sql("SELECT encode(sha256, 'hex'), size_bytes, mime_type FROM files ORDER BY id"),
      `${sha256(first)}|${first.length}|application/zip\n${sha256(second)}|${second.length}|application/zip`,
    );
  });

  await t.test('Content, byte count and headers match.', async () => {
    for (const [file, content] of [[files[0]!, first], [files[1]!, second]] as const) {
      const response = await download(file.url, tinaCookie);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-length'), String(content.length));
      assert.equal(response.headers.get('content-type'), 'application/zip');
      assert.equal(response.headers.get('accept-ranges'), 'bytes');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      // Served before Next.js, so the policy of the proxy does not replace the stricter one of downloads.
      assert.equal(response.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'; sandbox");
      assert.ok(response.headers.get('last-modified'));
      assert.equal(response.headers.get('content-disposition'),
        `attachment; filename="Gr__e _final_ (1).zip"; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%22final%22%20%281%29.zip`);
      assert.equal(sha256(Buffer.from(await response.arrayBuffer())), sha256(content));
    }
  });

  await t.test('HEAD, range, unchanged content and invalid range.', async () => {
    const url = files[0]!.url;
    const head = await download(url, tinaCookie, {}, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(first.length));
    const etag = head.headers.get('etag')!;

    const part = await download(url, tinaCookie, { Range: 'bytes=100-199', 'If-Range': etag });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 100-199/${first.length}`);
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), first.subarray(100, 200));

    const stale = await download(url, tinaCookie, { Range: 'bytes=100-199', 'If-Range': '"other"' });
    assert.equal(stale.status, 200);
    await stale.body?.cancel();

    assert.equal((await download(url, tinaCookie, { 'If-None-Match': etag })).status, 304);
    const outside = await download(url, tinaCookie, { Range: `bytes=${first.length}-` });
    assert.equal(outside.status, 416);
    assert.equal(outside.headers.get('content-range'), `bytes */${first.length}`);
  });

  await t.test('Without sign-in the address leads to the sign-in, without permission to the status page.', async () => {
    const url = files[0]!.url;
    const signedOut = await request(url);
    assert.equal(signedOut.status, 307);
    assert.equal(signedOut.headers.get('location'), `/?login=required&next=${encodeURIComponent(url)}#login`);

    const noraCookie = await cookieOf('Nora');
    for (const [path, cookie, headers] of [
      [url, noraCookie, {}], [url, noraCookie, { Range: 'bytes=0-1' }], ['/files/999999', tinaCookie, {}],
    ] as const) {
      const refused = await download(path, cookie, headers);
      assert.equal(refused.status, 404);
      assert.match(await refused.text(), /Diese Datei gibt es nicht oder du hast keinen Zugriff\./);
    }
    // Revoking applies to the very next request.
    await sql('DELETE FROM file_category_grants');
    assert.equal((await download(url, tinaCookie)).status, 404);
  });
});

test('A download can be resumed from an offset; every partial request checks the current grant.', async (t) => {
  const { sql, request, cookieOf, as, upload, output } = await setUpFiles(t);
  const content = randomBytes(3 * megabyte + 11);
  const size = content.length;
  const name = 'Übersicht „Maps“ & Ärger (Süd) – 100% #1;€.zip';
  const { url } = await upload(await as('Olga'), name, content);
  const tinaCookie = await cookieOf('Tina');
  const download = (headers: Record<string, string> = {}) => request(url, { headers: { Cookie: tinaCookie, ...headers } });
  const bytes = async (response: Response) => Buffer.from(await response.arrayBuffer());

  // The connection breaks off in the middle; the rest is asked for from there.
  const first = await download();
  const etag = first.headers.get('etag')!;
  const reader = first.body!.getReader();
  const received: Uint8Array[] = [];
  let offset = 0;
  while (offset < megabyte) {
    const { value } = await reader.read();
    assert.ok(value, 'The download ended early.');
    received.push(value);
    offset += value.length;
  }
  await reader.cancel();
  const rest = await download({ Range: `bytes=${offset}-`, 'If-Range': etag });
  assert.equal(rest.status, 206);
  assert.equal(rest.headers.get('content-range'), `bytes ${offset}-${size - 1}/${size}`);
  assert.equal(rest.headers.get('content-length'), String(size - offset));
  assert.equal(sha256(Buffer.concat([...received, await bytes(rest)])), sha256(content));

  // The name arrives unchanged, on parts as well.
  const part = await download({ Range: 'bytes=-10' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes ${size - 10}-${size - 1}/${size}`);
  assert.deepEqual(await bytes(part), content.subarray(size - 10));
  const encoded = part.headers.get('content-disposition')!.match(/filename\*=UTF-8''([^;]+)$/)![1]!;
  assert.equal(decodeURIComponent(encoded), name);

  for (const range of [`bytes=${size}-`, `bytes=${size + 5}-${size + 9}`, 'bytes=-0']) {
    const refused = await download({ Range: range });
    assert.equal(refused.status, 416, range);
    assert.equal(refused.headers.get('content-range'), `bytes */${size}`);
    assert.equal((await bytes(refused)).length, 0);
  }

  // The right is gone between two parts of the same download.
  await sql('DELETE FROM file_category_grants WHERE group_id = (SELECT id FROM groups WHERE name = \'Zuschauer\')');
  const revoked = await download({ Range: `bytes=${offset}-`, 'If-Range': etag });
  assert.equal(revoked.status, 404);
  assert.equal(revoked.headers.get('content-range'), null);
  assert.match(await revoked.text(), /Diese Datei gibt es nicht oder du hast keinen Zugriff\./);
  // A client going away is not an error of the server.
  assert.doesNotMatch(output(), /A download broke off|Could not serve a download/);
});

test('Chunks count only when complete, in the right order and with current upload permission.', async (t) => {
  const app = await setUpFiles(t);
  const { sql, origin, filesDir, cookieOf, as, categoryId } = app;
  const olga = await as('Olga');
  const olgaCookie = await cookieOf('Olga');
  const content = randomBytes(megabyte + 100);
  const { id } = await (await olga.create('Mod.zip', content.length)).json() as { id: string };

  // The connection breaks in the middle of a chunk.
  await new Promise<void>((resolve) => {
    const half = httpRequest(new URL(`/files/uploads/${id}`, origin), {
      method: 'PATCH',
      headers: {
        Cookie: olgaCookie, Origin: origin, 'Content-Type': 'application/octet-stream',
        'Content-Length': megabyte, 'Upload-Offset': '0',
      },
    });
    half.on('error', () => undefined);
    half.on('close', () => resolve());
    half.write(randomBytes(1000), () => setTimeout(() => half.destroy(), 500));
  });
  const status = await olga.send(`/files/uploads/${id}`);
  assert.deepEqual(await status.json(), { id, size: content.length, receivedBytes: 0, chunkBytes: megabyte });

  // The server notices the lost connection shortly after.
  let sent = await olga.chunk(id, 0, content.subarray(0, megabyte));
  for (let attempt = 0; sent.status === 409 && attempt < 50; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    sent = await olga.chunk(id, 0, content.subarray(0, megabyte));
  }
  assert.equal(sent.status, 200);

  const repeated = await olga.chunk(id, 0, content.subarray(0, megabyte));
  assert.equal(repeated.status, 409);
  assert.equal(((await repeated.json()) as { receivedBytes: number }).receivedBytes, megabyte);
  assert.equal((await olga.complete(id)).status, 409);
  assert.equal((await olga.chunk(id, megabyte, content.subarray(0, 101))).status, 422, 'longer than announced');
  assert.equal((await olga.chunk(id, megabyte, content.subarray(megabyte))).status, 200);
  const finished = await olga.complete(id);
  assert.equal(finished.status, 201);
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files"), sha256(content));

  // The answer got lost: finishing and asking again name the same file instead of an unknown upload.
  const { file } = await finished.json() as { file: { id: string } };
  const again = await olga.complete(id);
  assert.equal(again.status, 201);
  assert.deepEqual(await again.json(), { file: { id: file.id, url: `/files/${file.id}` } });
  assert.deepEqual(await (await olga.send(`/files/uploads/${id}`)).json(),
    { id, size: content.length, receivedBytes: content.length, chunkBytes: megabyte, fileId: file.id });
  assert.equal(await sql('SELECT count(*) FROM files'), '1');
  assert.equal((await (await as('Tina')).complete(id)).status, 404, 'only the uploader learns the file');

  // Only the own upload, no oversized name, no more than fits on the disk.
  const other = await (await olga.create('Zweite.zip', 10)).json() as { id: string };
  assert.equal((await (await as('Tina')).send(`/files/uploads/${other.id}`)).status, 404);
  assert.equal((await olga.create('a/b', 1)).status, 422);
  const full = await olga.create('Riesig.bin', Number.MAX_SAFE_INTEGER);
  assert.equal(full.status, 507);
  assert.match(((await full.json()) as { error: string }).error, /^Nicht genug Speicher: .+ nötig, .+ frei\.$/);

  // Download only is not enough, also by direct request.
  const readOnly = await (await as('Tina')).create('Nein.zip', 1);
  assert.equal(readOnly.status, 403);
  assert.deepEqual(await readOnly.json(), { error: 'Kein Uploadrecht für „Patches“.', reason: 'no-upload-right' });
  assert.equal((await (await as('Nora')).create('Nein.zip', 1)).status, 404);

  // Losing the right also frees idle uploads and their partial content without any request.
  await olga.create('Liegt.zip', 30);
  await sql(`UPDATE file_category_grants SET access = 'download' WHERE category_id = ${categoryId}`);
  await waitFor(async () => await sql('SELECT count(*) FROM upload_sessions') === '0', 'the sweep frees the idle uploads');
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);

  // Cancelling frees the partial content too.
  await sql(`UPDATE file_category_grants SET access = 'upload' WHERE category_id = ${categoryId}`);
  const cancelled = await (await olga.create('Weg.zip', 10)).json() as { id: string };
  assert.equal((await olga.send(`/files/uploads/${cancelled.id}`, { method: 'DELETE' })).status, 200);
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
  assert.equal((await olga.complete(cancelled.id)).status, 404);
});

test('Losing the upload right refuses the next chunk and an attempt to continue.', async (t) => {
  // No periodic sweep during this test: it could free the upload first, and the request would then find nothing.
  const { sql, filesDir, as, categoryId } = await setUpFiles(t, { LEETNET_SESSION_SWEEP_SECONDS: '3600' });
  const olga = await as('Olga');
  const content = randomBytes(10);
  const running = await (await olga.create('Lauf.zip', 20)).json() as { id: string };
  const paused = await (await olga.create('Pause.zip', 20)).json() as { id: string };
  assert.equal((await olga.chunk(paused.id, 0, content)).status, 200);
  await sql(`UPDATE file_category_grants SET access = 'download' WHERE category_id = ${categoryId}`);

  const refusedChunk = await olga.chunk(running.id, 0, content);
  assert.equal(refusedChunk.status, 403);
  assert.deepEqual(await refusedChunk.json(), { error: 'Kein Uploadrecht für „Patches“.', reason: 'no-upload-right' });
  assert.equal((await olga.send(`/files/uploads/${paused.id}`)).status, 403);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
});

test('Upload entry points reject a foreign origin, a missing session and deactivated accounts.', async (t) => {
  // No periodic sweep during this test: it would free the upload of the disabled account, and the row that shows
  // the refused writes stored nothing would be gone.
  const { sql, origin, cookieOf, client, as } = await setUpFiles(t, { LEETNET_SESSION_SWEEP_SECONDS: '3600' });
  const olga = await as('Olga');
  const { id } = await (await olga.create('Mod.zip', 4)).json() as { id: string };
  const olgaCookie = await cookieOf('Olga');
  const writes = (user: ReturnType<typeof client>) => [
    user.create('X.zip', 4),
    user.chunk(id, 0, Buffer.from('abcd')),
    user.complete(id),
    user.send(`/files/uploads/${id}`, { method: 'DELETE' }),
  ];
  const statuses = async (responses: Promise<Response>[]) => (await Promise.all(responses)).map((response) => response.status);

  assert.deepEqual(await statuses(writes(client({ Cookie: olgaCookie, Origin: 'http://fremd.example' }))), [403, 403, 403, 403]);
  const signedOut = client({ Origin: origin });
  assert.deepEqual(await statuses([...writes(signedOut), signedOut.send(`/files/uploads/${id}`)]), [401, 401, 401, 401, 401]);
  await sql("UPDATE accounts SET status = 'disabled' WHERE nickname = 'Olga'");
  assert.deepEqual(await statuses([...writes(olga), olga.send(`/files/uploads/${id}`)]), [401, 401, 401, 401, 401]);
  assert.equal(await sql('SELECT received_bytes FROM upload_sessions'), '0');
  assert.equal(await sql('SELECT count(*) FROM files'), '0');
});

test('Without a usable storage directory the server does not start.', async (t) => {
  const readOnly = await mkdtemp(join(tmpdir(), 'leetnet-files-'));
  await chmod(readOnly, 0o555);
  t.after(async () => {
    await chmod(readOnly, 0o755);
    await rm(readOnly, { recursive: true, force: true });
  });
  for (const directory of ['', join(readOnly, 'fehlt'), readOnly]) {
    // Root ignores file permissions.
    if (directory === readOnly && process.getuid?.() === 0) continue;
    const { code, output } = await webAppStartFailure(t, { LEETNET_FILES_DIR: directory });
    assert.equal(code, 1, output);
    assert.match(output, /File storage is not usable \(LEETNET_FILES_DIR\)/);
    assert.doesNotMatch(output, /Ready on/);
  }
});

test('The catalogue and file links follow the current grant; only those allowed can upload.', async (t) => {
  const { sql, request, cookieOf, as, upload, categoryId } = await setUpFiles(t);
  const olga = await as('Olga');
  const tina = await as('Tina');
  const tinaCookie = await cookieOf('Tina');
  const get = (url: string, cookie = tinaCookie) => request(url, { headers: { Cookie: cookie } });
  const files = [await upload(olga, 'Karte.png', randomBytes(1200)), await upload(olga, 'Patch.zip', randomBytes(2500))];
  const links = async (cookie: string) => Promise.all(files.map(async ({ url }) => {
    const response = await get(url, cookie);
    await response.body?.cancel();
    return response.status;
  }));

  // The page names the category and its numbers; the files come from the list, without storage keys.
  const page = await (await get(`/files/categories/${categoryId}`)).text();
  for (const text of ['Nur herunterladen', '2 Dateien']) assert.ok(page.includes(text), text);
  const listed = await (await get(`/files/list?category=${categoryId}`)).text();
  for (const text of ['Karte.png', 'Patch.zip', '"sizeBytes":1200', '"sizeBytes":2500']) assert.ok(listed.includes(text), text);
  for (const key of (await sql('SELECT storage_key FROM files')).split('\n')) assert.ok(!listed.includes(key) && !page.includes(key), 'storage key');

  // Download only: no new upload and no chunk into someone else's upload.
  assert.equal((await tina.create('Nein.zip', 1)).status, 403);
  const open = await (await olga.create('Offen.zip', 4)).json() as { id: string };
  assert.equal((await tina.chunk(open.id, 0, Buffer.from('nein'))).status, 404);
  assert.equal(await sql('SELECT received_bytes FROM upload_sessions'), '0');

  // A second group still grants the download after the first one lost it.
  await sql(`
    INSERT INTO groups (name) VALUES ('Helfer');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Tina' AND g.name = 'Helfer';
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT ${categoryId}, id, 'download' FROM groups WHERE name = 'Helfer';
    DELETE FROM file_category_grants WHERE group_id = (SELECT id FROM groups WHERE name = 'Zuschauer');
  `);
  assert.deepEqual(await links(tinaCookie), [200, 200]);
  assert.deepEqual(await links(await cookieOf('Nora')), [404, 404]);

  await sql("DELETE FROM file_category_grants WHERE group_id = (SELECT id FROM groups WHERE name = 'Helfer')");
  assert.deepEqual(await links(tinaCookie), [404, 404]);
  assert.equal((await get(`/files/categories/${categoryId}`)).status, 404);
  assert.ok(!(await (await get('/files')).text()).includes('Karte.png'));
});

test('If saving the metadata fails, no catalogue entry and no permanently used storage results.', async (t) => {
  const { sql, filesDir, as, output } = await setUpFiles(t);
  const olga = await as('Olga');
  await sql(`
    CREATE FUNCTION fail_file_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'metadata test failure'; END $$;
    CREATE TRIGGER fail_file_insert BEFORE INSERT ON files FOR EACH ROW EXECUTE FUNCTION fail_file_insert();
  `);
  const content = randomBytes(megabyte + 3);
  const open = async (name: string) => {
    const { id } = await (await olga.create(name, content.length)).json() as { id: string };
    assert.equal((await olga.chunk(id, 0, content.subarray(0, megabyte))).status, 200);
    assert.equal((await olga.chunk(id, megabyte, content.subarray(megabyte))).status, 200);
    return id;
  };
  const kept = await open('Bleibt.zip');
  const dropped = await open('Weg.zip');

  for (const id of [kept, dropped]) {
    const failed = await olga.complete(id);
    assert.equal(failed.status, 500, output());
    assert.deepEqual(await failed.json(), { error: 'Die Übertragung ist fehlgeschlagen. Versuche es erneut.' });
  }
  assert.equal(await sql('SELECT count(*) FROM files'), '0');
  assert.deepEqual(await readdir(join(filesDir, 'content')), []);
  assert.equal((await readdir(join(filesDir, 'partial'))).length, 2);

  // The upload stays open: cancelling frees its storage, finishing again succeeds once the metadata can be stored.
  assert.equal((await olga.send(`/files/uploads/${dropped}`, { method: 'DELETE' })).status, 200);
  await sql('DROP TRIGGER fail_file_insert ON files; DROP FUNCTION fail_file_insert()');
  assert.equal((await olga.complete(kept)).status, 201);
  assert.equal(await sql("SELECT name || ':' || encode(sha256, 'hex') FROM files"), `Bleibt.zip:${sha256(content)}`);
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
  assert.equal((await readdir(join(filesDir, 'content'))).length, 1);
});

test('A grant changed during completion waits for it; neither of the two fails.', async (t) => {
  const { sql, database, categoryId, as, output } = await setUpFiles(t);
  const olga = await as('Olga');
  const admin = await as('Admin', 'Admin-Test-123');
  // Holds the insert of the file, so that the change arrives while the upload has its locks.
  await sql(`
    CREATE FUNCTION hold_file_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_advisory_xact_lock(42); RETURN NEW; END $$;
    CREATE TRIGGER hold_file_insert BEFORE INSERT ON files FOR EACH ROW EXECUTE FUNCTION hold_file_insert();
  `);
  const holder = await databaseClient(t, database);
  await holder.query('SELECT pg_advisory_lock(42)');
  const blocked = (count: number) => waitFor(async () => Number(await sql(
    "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
  )) >= count, `${count} blocked requests`);

  const { id } = await (await olga.create('Karte.zip', 3)).json() as { id: string };
  assert.equal((await olga.chunk(id, 0, Buffer.from('abc'))).status, 200);
  const finished = olga.complete(id);
  await blocked(1);
  const body = new FormData();
  body.set('intent', 'grant');
  body.set('groupId', await sql("SELECT id FROM groups WHERE name = 'Orga'"));
  body.set('access', 'download');
  const changed = admin.send(`/admin/api/file-categories/${categoryId}`, { method: 'POST', body });
  await blocked(2);
  await holder.query('SELECT pg_advisory_unlock(42)');

  assert.equal((await finished).status, 201, output());
  assert.equal((await changed).status, 200, output());
  assert.equal(await sql('SELECT count(*) FROM files'), '1');
});

test('If there is not enough free space, the upload is rejected before the first byte.', async (t) => {
  // The reserve alone is larger than any disk of the test machine.
  const { sql, filesDir, as } = await setUpFiles(t, { LEETNET_FILES_RESERVE_MB: String(1024 * 1024 * 1024) });
  const refused = await (await as('Olga')).create('Klein.zip', 1);
  assert.equal(refused.status, 507);
  const { error, reason } = await refused.json() as { error: string; reason: string };
  assert.equal(reason, 'storage-full');
  assert.match(error, /^Nicht genug Speicher: 1 B nötig, 0 B frei\.$/);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
});

test('After a restart an upload resumes; expired and orphaned data is freed.', async (t) => {
  // Several uploads stay open at once here.
  const { app, sql, filesDir, as, upload } = await setUpFiles(t, { LEETNET_UPLOAD_MAX_OPEN: '10' });
  const olga = await as('Olga');
  const content = randomBytes(3 * megabyte - 7);
  const { id } = await (await olga.create('Spiel.zip', content.length)).json() as { id: string };
  assert.equal((await olga.chunk(id, 0, content.subarray(0, megabyte))).status, 200);

  // Abandoned an hour past the expiry of 24 hours.
  const { id: expired } = await (await olga.create('Alt.zip', 10)).json() as { id: string };
  assert.equal((await olga.chunk(expired, 0, content.subarray(0, 4))).status, 200);
  await sql(`UPDATE upload_sessions SET last_activity_at = CURRENT_TIMESTAMP - interval '25 hours' WHERE id = '${expired}'`);
  // Contents nothing refers to, as a crash or a restored backup leaves them. A fresh partial content may belong to
  // an upload being opened; names that are no storage key are not Leetnet's.
  const orphan = (directory: string, name: string, data = 'x') => writeFile(join(filesDir, directory, name), data);
  const [oldPartial, freshPartial, oldContent] = [randomUUID(), randomUUID(), randomUUID()];
  await orphan('partial', oldPartial);
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await utimes(join(filesDir, 'partial', oldPartial), twoHoursAgo, twoHoursAgo);
  await orphan('partial', freshPartial);
  await orphan('content', oldContent);
  await orphan('content', 'notiz.txt');
  await upload(olga, 'Fertig.zip', randomBytes(100));

  // A crash while finishing: the complete contents were already moved, the commit did not happen.
  const crashed = randomBytes(1500);
  const moved = async (name: string) => {
    const { id: movedId } = await (await olga.create(name, crashed.length)).json() as { id: string };
    assert.equal((await olga.chunk(movedId, 0, crashed)).status, 200);
    const key = await sql(`SELECT storage_key FROM upload_sessions WHERE id = '${movedId}'`);
    await rename(join(filesDir, 'partial', key), join(filesDir, 'content', key));
    return { movedId, key };
  };
  const recovered = await moved('Absturz.zip');
  const abandoned = await moved('Verworfen.zip');

  await app.restart();

  assert.equal(await sql(`SELECT count(*) FROM upload_sessions WHERE id = '${expired}'`), '0');
  const openKey = await sql(`SELECT storage_key FROM upload_sessions WHERE id = '${id}'`);
  const fileKey = await sql("SELECT storage_key FROM files WHERE name = 'Fertig.zip'");
  assert.deepEqual((await readdir(join(filesDir, 'partial'))).sort(), [freshPartial, openKey].sort());
  // Complete contents are never removed by the sweep: against a wrong database that would empty the storage.
  assert.deepEqual((await readdir(join(filesDir, 'content'))).sort(),
    [fileKey, oldContent, recovered.key, abandoned.key, 'notiz.txt'].sort());

  const again = await as('Olga');
  // Finishing again takes the moved content back; cancelling frees it.
  assert.equal((await again.complete(recovered.movedId)).status, 201);
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files WHERE name = 'Absturz.zip'"), sha256(crashed));
  assert.equal((await again.send(`/files/uploads/${abandoned.movedId}`, { method: 'DELETE' })).status, 200);
  assert.ok(!(await readdir(join(filesDir, 'content'))).includes(abandoned.key));

  // The checksum is rebuilt from the partial content while the remaining chunks arrive.
  const status = await again.send(`/files/uploads/${id}`);
  assert.deepEqual(await status.json(), { id, size: content.length, receivedBytes: megabyte, chunkBytes: megabyte });
  assert.equal((await again.chunk(id, megabyte, content.subarray(megabyte, 2 * megabyte))).status, 200);
  assert.equal((await again.chunk(id, 2 * megabyte, content.subarray(2 * megabyte))).status, 200);
  assert.equal((await again.complete(id)).status, 201);
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files WHERE name = 'Spiel.zip'"), sha256(content));
  assert.equal(sha256(await readFile(join(filesDir, 'content', openKey))), sha256(content));
});

test('An upload of several hundred MB uses memory independent of the file size.', async (t) => {
  const { app, sql, as } = await setUpFiles(t, { LEETNET_UPLOAD_CHUNK_MB: '16', NODE_OPTIONS: '--max-old-space-size=128' });
  const olga = await as('Olga');
  const chunkBytes = 16 * megabyte;
  const size = 20 * chunkBytes + 12_345;
  const { id } = await (await olga.create('Gross.zip', size)).json() as { id: string; chunkBytes: number };

  // Resetting the peak to the current size leaves only what the upload adds.
  await writeFile(`/proc/${app.pid()}/clear_refs`, '5');
  const before = await peakMemory(app.pid());
  const hash = createHash('sha256');
  for (let offset = 0; offset < size; offset += chunkBytes) {
    const chunk = randomBytes(Math.min(chunkBytes, size - offset));
    hash.update(chunk);
    const sent = await olga.chunk(id, offset, chunk);
    assert.equal(sent.status, 200, await sent.clone().text());
  }
  assert.equal((await olga.complete(id)).status, 201);
  const grown = await peakMemory(app.pid()) - before;
  assert.equal(await sql("SELECT encode(sha256, 'hex') FROM files"), hash.digest('hex'));
  // Holding the file would add its size; holding a few chunks at a time stays far below.
  assert.ok(grown < size / 3, `The server grew by ${Math.round(grown / megabyte)} MB for a file of ${Math.round(size / megabyte)} MB.`);
});

test('A download of several hundred MB uses memory independent of the file size.', async (t) => {
  const { app, sql, categoryId, filesDir, cookieOf } = await setUpFiles(t, { NODE_OPTIONS: '--max-old-space-size=128' });
  // The file is put into the storage directly; uploading is covered above.
  const key = randomUUID();
  const size = 320 * megabyte + 12_345;
  const hash = createHash('sha256');
  const handle = await open(join(filesDir, 'content', key), 'wx');
  try {
    for (let offset = 0; offset < size; offset += 16 * megabyte) {
      const chunk = randomBytes(Math.min(16 * megabyte, size - offset));
      hash.update(chunk);
      await handle.writeFile(chunk);
    }
  } finally {
    await handle.close();
  }
  const checksum = hash.digest('hex');
  const id = await sql(`
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT ${categoryId}, 'Gross.zip', '${key}', ${size}, 'application/zip', decode('${checksum}', 'hex'), id
      FROM accounts WHERE nickname = 'Olga'
      RETURNING id`);
  const cookie = await cookieOf('Tina');

  // Resetting the peak to the current size leaves only what the download adds.
  await writeFile(`/proc/${app.pid()}/clear_refs`, '5');
  const before = await peakMemory(app.pid());
  const response = await app.request(`/files/${id}`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  // A reader that is slower than the disk: the server must wait instead of buffering the file.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const received = createHash('sha256');
  let length = 0;
  const reader = response.body!.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    const chunk = part.value;
    received.update(chunk);
    length += chunk.length;
  }
  const grown = await peakMemory(app.pid()) - before;
  assert.equal(length, size);
  assert.equal(received.digest('hex'), checksum);
  assert.ok(grown < size / 3, `The server grew by ${Math.round(grown / megabyte)} MB for a file of ${Math.round(size / megabyte)} MB.`);
});
