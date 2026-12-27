import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdir, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setUpFiles } from '../fixtures/files-app';

const refusal = async (response: Response) => response.json() as Promise<{ error: string; reason?: string }>;
const idOf = async (response: Response) => {
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json() as { id: string }).id;
};

// A second account that may upload, besides Olga.
const addUploader = (sql: (query: string) => Promise<string>) => sql(`
  INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Nora' AND g.name = 'Orga';
`);

test('The number of open uploads is limited per account, other accounts stay unaffected.', async (t) => {
  const { sql, filesDir, as } = await setUpFiles(t);
  await addUploader(sql);
  const olga = await as('Olga');
  const nora = await as('Nora');

  const ids: string[] = [];
  for (const name of ['A.zip', 'B.zip', 'C.zip']) ids.push(await idOf(await olga.create(name, 10)));
  const refused = await olga.create('D.zip', 10);
  assert.equal(refused.status, 409);
  const { error, reason } = await refusal(refused);
  assert.equal(reason, 'too-many-uploads');
  assert.match(error, /^Du hast schon 3 offene Uploads\./);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '3');
  assert.equal((await readdir(join(filesDir, 'partial'))).length, 3);

  await idOf(await nora.create('E.zip', 10));
  assert.equal((await olga.send(`/files/uploads/${ids[0]}`, { method: 'DELETE' })).status, 200);
  await idOf(await olga.create('D.zip', 10));

  // Requests at the same time cannot pass the limit together.
  assert.equal((await nora.send(`/files/uploads/${await idOf(await nora.create('F.zip', 10))}`, { method: 'DELETE' })).status, 200);
  const statuses = await Promise.all(['G', 'H', 'I', 'J'].map(async (name) => (await nora.create(name, 10)).status));
  assert.deepEqual(statuses.sort(), [201, 201, 409, 409]);
});

test('From the second upload on, an account may only reserve its share of the storage.', async (t) => {
  const { sql, filesDir, as } = await setUpFiles(t, { LEETNET_UPLOAD_ACCOUNT_SHARE_PERCENT: '1', LEETNET_FILES_RESERVE_MB: '0' });
  await addUploader(sql);
  const olga = await as('Olga');
  const { bavail, bsize } = await statfs(filesDir);
  // Far from the limit of 1 % on both sides, so other writers on the test machine do not decide the test.
  const twoPercent = Math.floor(bavail * bsize / 50);

  await idOf(await olga.create('Image.iso', twoPercent));
  const refused = await olga.create('Patch.zip', 1);
  assert.equal(refused.status, 409);
  const { error, reason } = await refusal(refused);
  assert.equal(reason, 'upload-share');
  assert.match(error, /^Deine offenen Uploads reservieren schon .+ dein Anteil von .+\./);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '1');
  assert.equal((await readdir(join(filesDir, 'partial'))).length, 1);

  const nora = await as('Nora');
  await idOf(await nora.create('Image.iso', twoPercent));
});

test('An upload without any chunk expires earlier than a started one.', async (t) => {
  const { app, sql, filesDir, as } = await setUpFiles(t, { LEETNET_UPLOAD_MAX_OPEN: '10' });
  const olga = await as('Olga');
  const stale = await idOf(await olga.create('Nie.zip', 10));
  const recent = await idOf(await olga.create('Gleich.zip', 10));
  const started = await idOf(await olga.create('Begonnen.zip', 10));
  assert.equal((await olga.chunk(started, 0, randomBytes(4))).status, 200);
  const idle = (id: string, minutes: number) => sql(
    `UPDATE upload_sessions SET last_activity_at = CURRENT_TIMESTAMP - interval '${minutes} minutes' WHERE id = '${id}'`);
  await idle(stale, 31);
  await idle(recent, 29);
  await idle(started, 31);

  // The server sweeps at startup.
  await app.restart();

  assert.equal(await sql('SELECT file_name FROM upload_sessions ORDER BY file_name'), 'Begonnen.zip\nGleich.zip');
  const keys = (await sql('SELECT storage_key FROM upload_sessions')).split('\n');
  assert.deepEqual((await readdir(join(filesDir, 'partial'))).sort(), keys.sort());
});

test("Admins cancel an account's open upload and free its storage.", async (t) => {
  const { sql, filesDir, request, origin, cookieOf, as, client } = await setUpFiles(t, { LEETNET_UPLOAD_MAX_OPEN: '1' });
  const olga = await as('Olga');
  const content = randomBytes(10);
  const id = await idOf(await olga.create('Spiel.zip', content.length));
  assert.equal((await olga.chunk(id, 0, content.subarray(0, 4))).status, 200);

  const admin = client({ Cookie: await cookieOf('Admin', 'Admin-Test-123'), Origin: origin });
  const cancel = (user: typeof admin, headers: Record<string, string> = {}) => {
    const body = new FormData();
    body.set('intent', 'cancel');
    return user.send(`/admin/api/uploads/${id}`, { method: 'POST', body, headers });
  };
  // Neither the owner nor a foreign origin nor a signed-out request.
  assert.equal((await cancel(olga)).status, 403);
  assert.equal((await cancel(admin, { Origin: 'http://fremd.test' })).status, 403);
  assert.equal((await request(`/admin/api/uploads/${id}`, { method: 'POST', headers: { Origin: origin } })).status, 401);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '1');
  assert.equal((await olga.create('Zweites.zip', 1)).status, 409);

  assert.equal((await cancel(admin)).status, 200);
  assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
  assert.deepEqual(await readdir(join(filesDir, 'partial')), []);
  assert.equal((await cancel(admin)).status, 404);
  const next = await olga.chunk(id, 4, content.subarray(4));
  assert.equal(next.status, 404);
  assert.equal((await refusal(next)).error, 'Diesen Upload gibt es nicht mehr. Er wurde abgebrochen oder ist abgelaufen.');
  await idOf(await olga.create('Zweites.zip', 1));
});

test('Admins limit the size of one file; open uploads go on and the storage in use counts them.', async (t) => {
  const { sql, filesDir, request, origin, cookieOf, as, client } = await setUpFiles(t);
  const olga = await as('Olga');
  const admin = client({ Cookie: await cookieOf('Admin', 'Admin-Test-123'), Origin: origin });
  const limit = (user: typeof admin, maxFileMb: string) => {
    const body = new FormData();
    body.set('maxFileMb', maxFileMb);
    return user.send('/admin/api/upload-settings', { method: 'POST', body });
  };
  const running = await idOf(await olga.create('Laeuft.zip', 2_000_000));

  assert.equal((await limit(olga, '1')).status, 403);
  assert.equal((await request('/admin/api/upload-settings', { method: 'POST', headers: { Origin: origin } })).status, 401);
  assert.match((await limit(admin, '-1')).headers.get('location')!, /limit=invalid/);
  assert.equal(await sql('SELECT upload_max_file_mb FROM installation'), '0');
  assert.match((await limit(admin, '1')).headers.get('location')!, /limit=saved/);

  const refused = await olga.create('Gross.zip', 1_000_001);
  assert.equal(refused.status, 413);
  const { error, reason } = await refusal(refused);
  assert.equal(reason, 'file-too-large');
  assert.match(error, /^Die Datei ist zu groß: .+, erlaubt sind höchstens .+ je Datei\.$/);
  assert.equal((await readdir(join(filesDir, 'partial'))).length, 1);
  await idOf(await olga.create('Passt.zip', 1_000_000));
  assert.equal((await olga.chunk(running, 0, randomBytes(4))).status, 200);
});
