// Acceptance of the file storage (v0.3) against the offline Compose stack: uploads and downloads across
// restarts, refused and revoked access, and a backup restored into an empty database and file volume.
import assert from 'node:assert/strict';
import { createCipheriv, createHash } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isolatedInstallation } from '../fixtures/installation';

const megabyte = 1024 * 1024;
// 20 chunks of the default size of 16 MB.
const chunkBytes = 16 * megabyte;
const archiveChunks = 20;
const archiveSize = archiveChunks * chunkBytes;
const imageName = 'abnahme-bild.png';
const archiveName = 'abnahme-archiv.zip';
const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpkwgAAAABJRU5ErkJggg==', 'base64');
const adminPassword = 'Startpasswort-123';

// The same bytes for the same position every time, without keeping the archive in memory or on disk.
function archiveChunk(index: number) {
  const counter = Buffer.alloc(16);
  counter.writeUInt32BE(index, 0);
  return createCipheriv('aes-256-ctr', Buffer.alloc(32, 7), counter).update(Buffer.alloc(chunkBytes));
}

type Credentials = { nickname: string; password: string };

test('Die Dateiablage hält Neustart, Rechteentzug, Abbrüche und Wiederherstellung aus.', async (t) => {
  const installation = isolatedInstallation(t, { initialPassword: adminPassword, isolatedNetwork: true });
  const { compose, composeWithFile, sql } = installation;
  const backups = await mkdtemp(join(tmpdir(), 'leetnet-files-backup-'));
  t.after(() => rm(backups, { recursive: true, force: true }));
  await installation.build();
  await installation.buildWeb();
  let origin = await installation.startWeb();
  const restart = async () => {
    await compose(['down', '--remove-orphans']);
    origin = await installation.startWeb();
  };

  // One signed-in account. Origin and session are those of the current start of the stack.
  const signIn = async ({ nickname, password }: Credentials) => {
    const signedIn = await fetch(`${origin}/login`, {
      method: 'POST', headers: { Origin: origin },
      body: new URLSearchParams({ nickname, password }), redirect: 'manual',
    });
    const cookie = signedIn.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    const headers = { Cookie: cookie, Origin: origin };
    const send = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
      fetch(`${origin}${path}`, { redirect: 'manual', ...init, headers: { ...headers, ...init.headers } });
    const create = (categoryId: string, name: string, size: number) => send('/files/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId, name, size, type: 'application/octet-stream', lastModified: 1_700_000_000_000 }),
    });
    const open = async (categoryId: string, name: string, size: number) => {
      const response = await create(categoryId, name, size);
      assert.equal(response.status, 201, await response.clone().text());
      const upload = await response.json() as { id: string; chunkBytes: number };
      assert.equal(upload.chunkBytes, chunkBytes);
      return upload.id;
    };
    const chunk = (id: string, offset: number, data: Buffer) => send(`/files/uploads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream', 'Upload-Offset': String(offset) },
      body: new Uint8Array(data),
    });
    const store = async (id: string, offset: number, data: Buffer) => {
      const response = await chunk(id, offset, data);
      assert.equal(response.status, 200, await response.clone().text());
    };
    const complete = async (id: string) => {
      const response = await send(`/files/uploads/${id}/complete`, { method: 'POST' });
      assert.equal(response.status, 201, await response.clone().text());
      return (await response.json() as { file: { id: string; url: string } }).file;
    };
    return { headers, send, create, open, chunk, store, complete };
  };
  type Client = Awaited<ReturnType<typeof signIn>>;

  const posted = async <T>(client: Client, path: string, form: Record<string, string>) => {
    const response = await client.send(path, { method: 'POST', body: new URLSearchParams(form) });
    assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
    return await response.json() as T;
  };

  // The organiser sets up everything through the administration, as the product plan describes it.
  const admin = await signIn({ nickname: 'Admin', password: adminPassword });
  const category = (await posted<{ id: string }>(admin, '/admin/api/file-categories', { name: 'Patches' })).id;
  const participant = async (firstName: string, groups: string[]) => {
    const credentials = await posted<Credentials>(admin, '/admin/api/participants', { firstName, lastName: 'Abnahme' });
    const accountId = await sql(`SELECT id FROM accounts WHERE nickname = '${credentials.nickname}'`);
    for (const group of groups) await posted(admin, `/admin/api/groups/${group}`, { intent: 'add-member', accountId });
    return { ...credentials, accountId };
  };
  const group = async (name: string, access: 'download' | 'upload') => {
    const { id } = await posted<{ id: string }>(admin, '/admin/api/groups', { name });
    await posted(admin, `/admin/api/file-categories/${category}`, { intent: 'grant', groupId: id, access });
    return id;
  };
  const crew = await group('Orga', 'upload');
  const readers = await group('Leser', 'download');
  const guests = await group('Gäste', 'download');
  const olga = await participant('Olga', [crew]);
  const rita = await participant('Rita', [readers, guests]);

  const partialFiles = async () =>
    (await compose(['exec', '-T', 'web', 'ls', '-A', '/var/lib/leetnet/files/partial'])).stdout.split('\n').filter(Boolean).sort();
  const storedFiles = async () =>
    (await compose(['exec', '-T', 'web', 'ls', '-A', '/var/lib/leetnet/files/content'])).stdout.split('\n').filter(Boolean).sort();

  // A small image in one piece, and the first half of a large archive.
  let uploader = await signIn(olga);
  const imageUpload = await uploader.open(category, imageName, image.length);
  await uploader.store(imageUpload, 0, image);
  const imageFile = await uploader.complete(imageUpload);
  const archiveHash = createHash('sha256');
  const archiveUpload = await uploader.open(category, archiveName, archiveSize);
  const sendArchive = async (client: Client, from: number, to: number) => {
    for (let index = from; index < to; index += 1) {
      const data = archiveChunk(index);
      archiveHash.update(data);
      await client.store(archiveUpload, index * chunkBytes, data);
    }
  };
  const half = archiveChunks / 2;
  await sendArchive(uploader, 0, half);

  await t.test('Ein reines Downloadkonto kann auch per direkter Anfrage nichts hochladen.', async () => {
    const reader = await signIn(rita);
    const opened = await reader.create(category, 'fremd.zip', 4);
    assert.equal(opened.status, 403, await opened.clone().text());
    assert.equal((await opened.json() as { reason: string }).reason, 'no-upload-right');
    // Another account's open upload does not exist for it.
    assert.equal((await reader.chunk(archiveUpload, half * chunkBytes, Buffer.from('fremd'))).status, 404);
    assert.equal((await reader.send(`/files/uploads/${archiveUpload}/complete`, { method: 'POST' })).status, 404);
    assert.equal((await reader.send(`/files/uploads/${archiveUpload}`, { method: 'DELETE' })).status, 404);
    assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '1');
  });

  await t.test('Ein abgebrochener Upload hinterlässt weder Eintrag noch Teildatei.', async () => {
    const before = await partialFiles();
    assert.equal(before.length, 1);
    const abandoned = await uploader.open(category, 'abgebrochen.zip', 2 * chunkBytes);
    await uploader.store(abandoned, 0, archiveChunk(0));
    assert.equal((await partialFiles()).length, 2);
    assert.equal((await uploader.send(`/files/uploads/${abandoned}`, { method: 'DELETE' })).status, 200);
    assert.deepEqual(await partialFiles(), before);
    assert.equal((await storedFiles()).length, 1);
    assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '1');
    assert.equal(await sql('SELECT name FROM files'), imageName);
  });

  // The whole stack goes down while a chunk is on its way.
  const inFlight = httpRequest(new URL(`/files/uploads/${archiveUpload}`, origin), {
    method: 'PATCH',
    headers: {
      ...uploader.headers, 'Content-Type': 'application/octet-stream',
      'Content-Length': chunkBytes, 'Upload-Offset': String(half * chunkBytes),
    },
  });
  inFlight.on('error', () => undefined);
  inFlight.on('response', (response) => response.resume());
  await new Promise<void>((resolve) => inFlight.write(archiveChunk(half).subarray(0, megabyte), () => resolve()));
  await restart();
  inFlight.destroy();

  uploader = await signIn(olga);
  const state = await uploader.send(`/files/uploads/${archiveUpload}`);
  assert.equal(state.status, 200);
  assert.equal((await state.json() as { receivedBytes: number }).receivedBytes, half * chunkBytes);
  await sendArchive(uploader, half, archiveChunks);
  const archiveFile = await uploader.complete(archiveUpload);
  const files = [
    { ...imageFile, name: imageName, size: image.length, checksum: createHash('sha256').update(image).digest('hex') },
    { ...archiveFile, name: archiveName, size: archiveSize, checksum: archiveHash.digest('hex') },
  ];

  const assertDownloads = async (client: Client) => {
    for (const file of files) {
      const response = await client.send(file.url);
      assert.equal(response.status, 200, file.name);
      assert.equal(response.headers.get('content-length'), String(file.size));
      const hash = createHash('sha256');
      const body = response.body!.getReader();
      for (let part = await body.read(); !part.done; part = await body.read()) hash.update(part.value);
      assert.equal(hash.digest('hex'), file.checksum, file.name);
    }
  };

  await restart();
  await assertDownloads(await signIn(rita));
  assert.deepEqual(await partialFiles(), []);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');

  // Backup and restore with the commands of the README: database first, then the file directory.
  await compose(['stop', 'web']);
  const dump = join(backups, 'leetnet.dump');
  const archive = join(backups, 'leetnet-files.tar');
  await composeWithFile(['exec', '-T', 'db', 'sh', '-c',
    'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-acl'], { output: dump });
  await composeWithFile(['run', '--no-deps', '--rm', '-T', '--entrypoint', 'tar', 'web',
    '-C', '/var/lib/leetnet/files', '-cf', '-', '.'], { output: archive });
  assert.ok((await stat(dump)).size > 0);
  assert.ok((await stat(archive)).size > archiveSize);

  // Both volumes are lost.
  await compose(['down', '--volumes', '--remove-orphans']);
  await compose(['up', '--pull', 'never', '-d', '--wait', 'db']);
  await compose(['exec', '-T', 'db', 'sh', '-c', 'exec createdb -U "$POSTGRES_USER" leetnet_restore_test']);
  await composeWithFile(['exec', '-T', 'db', 'sh', '-c',
    'exec pg_restore --single-transaction --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d leetnet_restore_test'],
  { input: dump });
  await composeWithFile(['run', '--no-deps', '--rm', '-T', '--entrypoint', 'tar', 'web',
    '-C', '/var/lib/leetnet/files', '-xf', '-'], { input: archive });
  installation.useDatabase('leetnet_restore_test');
  origin = await installation.startWeb();

  const reader = await signIn(rita);
  await assertDownloads(reader);

  await t.test('Erst der Entzug der letzten berechtigenden Gruppe sperrt Katalog, Links und Dateikarte.', async () => {
    const organiser = await signIn({ nickname: 'Admin', password: adminPassword });
    const leave = (id: string) => posted(organiser, `/admin/api/groups/${id}`, { intent: 'remove-member', accountId: rita.accountId });
    const cards = async () => {
      const response = await reader.send(`/files/cards?${files.map((file) => `id=${file.id}`).join('&')}`);
      assert.equal(response.status, 200);
      const { cards: byId } = await response.json() as { cards: Record<string, { state: string }> };
      return files.map((file) => byId[file.id]!.state);
    };
    // What the catalog lists of a file: its name comes from the server-side list, searched by that name.
    const listed = async (name: string) => (await reader.send(`/files/list?q=${encodeURIComponent(name)}`)).text();

    await leave(readers);
    assert.equal((await reader.send(files[0]!.url)).status, 200);
    assert.deepEqual(await cards(), ['available', 'available']);
    for (const file of files) assert.ok((await listed(file.name)).includes(file.name), file.name);

    await leave(guests);
    for (const file of files) {
      for (const headers of [{}, { Range: 'bytes=0-0' }] as Record<string, string>[]) {
        const refused = await reader.send(file.url, { headers });
        assert.equal(refused.status, 404, file.name);
        assert.match(await refused.text(), /Diese Datei gibt es nicht oder du hast keinen Zugriff\./);
      }
    }
    assert.deepEqual(await cards(), ['forbidden', 'forbidden']);
    for (const file of files) assert.ok(!(await listed(file.name)).includes(file.name), file.name);
  });
});
