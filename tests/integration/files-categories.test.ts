import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Dateien-1';

test('Admins verwalten Kategorien und Freigaben; Teilnehmer werden abgewiesen.', async (t) => {
  const { installation: { sql }, origin, request, login, filesDir } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teil', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Tina';
  `);
  const participantsId = await sql('SELECT participant_group_id FROM installation');
  const adminGroupId = await sql('SELECT admin_group_id FROM installation');
  const orgaId = await sql("SELECT id FROM groups WHERE name = 'Orga'");

  const cookieOf = async (nickname: string, secret: string) => {
    const response = await login(nickname, secret);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };
  const admin = await cookieOf('Admin', 'Admin-Test-123');
  const tina = await cookieOf('Tina', password);

  const post = (cookie: string, path: string, fields: Record<string, string>, from = origin) =>
    request(`/admin/api/file-categories${path}`, {
      method: 'POST', headers: { Cookie: cookie, Origin: from }, body: new URLSearchParams(fields),
    });
  const expectError = async (response: Response, status: number, error: string) => {
    assert.equal(response.status, status);
    assert.equal((await response.json() as { error: string }).error, error);
  };
  const create = async (name: string) => {
    const response = await post(admin, '', { name });
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json() as { id: string }).id;
  };
  const names = async () => (await sql('SELECT name FROM file_categories ORDER BY position, id')).split('\n');
  const catalogue = async (path: string, cookie: string) => request(path, { headers: { Cookie: cookie } });

  const socket = io(origin, { transports: ['websocket'], extraHeaders: { Cookie: tina, Origin: origin }, reconnection: false });
  t.after(() => socket.disconnect());
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  const nextChange = () => new Promise<unknown>((resolve) => socket.once('files:changed', resolve));

  const created = nextChange();
  const patches = await create('  Patches ');
  assert.deepEqual(await created, {});
  const material = await create('Orga-Material');
  assert.deepEqual(await names(), ['Patches', 'Orga-Material']);

  await t.test('Namen sind ohne Groß-/Kleinschreibung eindeutig und begrenzt.', async () => {
    const taken = 'Eine Kategorie mit diesem Namen gibt es bereits.';
    await expectError(await post(admin, '', { name: 'PATCHES' }), 409, taken);
    await expectError(await post(admin, `/${material}`, { intent: 'rename', name: 'patches' }), 409, taken);
    for (const name of ['  ', 'x'.repeat(81)]) {
      await expectError(await post(admin, '', { name }), 422, 'Gib einen Kategorienamen mit 1 bis 80 Zeichen ein.');
    }
    assert.deepEqual(await names(), ['Patches', 'Orga-Material']);
  });

  await t.test('Teilnehmer, fremde Herkunft und Unbekanntes werden abgewiesen.', async () => {
    const forbidden = 'Du hast keinen Zugriff auf die Verwaltung.';
    const attempts: [string, Record<string, string>][] = [
      ['', { name: 'Neu' }],
      [`/${patches}`, { intent: 'rename', name: 'Neu' }],
      [`/${patches}`, { intent: 'move', direction: 'down' }],
      [`/${patches}`, { intent: 'grant', groupId: participantsId, access: 'upload' }],
      [`/${patches}`, { intent: 'delete' }],
    ];
    for (const [path, fields] of attempts) await expectError(await post(tina, path, fields), 403, forbidden);
    assert.equal((await post(admin, '', { name: 'Neu' }, 'http://fremd.example')).status, 403);
    assert.equal((await request('/admin/files', { headers: { Cookie: tina } })).status, 403);
    assert.deepEqual(await names(), ['Patches', 'Orga-Material']);
    assert.equal(await sql('SELECT count(*) FROM file_category_grants'), '0');

    const gone = 'Diese Kategorie oder diese Gruppe gibt es nicht mehr.';
    await expectError(await post(admin, '/999999', { intent: 'delete' }), 404, gone);
    await expectError(await post(admin, `/${patches}`, { intent: 'grant', groupId: '999999', access: 'download' }), 404, gone);
    await expectError(await post(admin, `/${patches}`, { intent: 'grant', groupId: orgaId, access: 'write' }), 422,
      'Diese Freigabe gibt es nicht.');
    await expectError(await post(admin, `/${patches}`, { intent: 'grant', groupId: adminGroupId, access: 'download' }), 409,
      'Admins haben in jeder Kategorie alle Rechte.');
  });

  await t.test('Reihenfolge ändern, am Rand ohne Wirkung.', async () => {
    for (const [id, direction, expected] of [
      [material, 'up', ['Orga-Material', 'Patches']],
      [material, 'up', ['Orga-Material', 'Patches']],
      [material, 'down', ['Patches', 'Orga-Material']],
    ] as const) {
      assert.equal((await post(admin, `/${id}`, { intent: 'move', direction })).status, 200);
      assert.deepEqual(await names(), expected);
    }
  });

  await t.test('Eine Freigabe bestimmt, wer die Kategorie sieht.', async () => {
    // Without a grant the participant sees neither the entry nor the address.
    assert.doesNotMatch(await (await catalogue('/files', tina)).text(), /Patches/);
    assert.equal((await catalogue(`/files/categories/${patches}`, tina)).status, 404);

    const granted = nextChange();
    assert.equal((await post(admin, `/${patches}`, { intent: 'grant', groupId: participantsId, access: 'download' })).status, 200);
    assert.deepEqual(await granted, {});
    assert.equal((await post(admin, `/${patches}`, { intent: 'grant', groupId: orgaId, access: 'upload' })).status, 200);

    const page = await catalogue(`/files/categories/${patches}`, tina);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Nur herunterladen/);
    assert.doesNotMatch(html, /Orga-Material/);
    assert.equal((await catalogue(`/files/categories/${material}`, tina)).status, 404);

    const overview = await (await request('/admin/permissions', { headers: { Cookie: admin } })).text();
    assert.match(overview, /Patches(<!-- -->)?: (<!-- -->)?Hoch- und herunterladen/);

    // A membership decides on the categories too, so the account is told to load again.
    const joined = nextChange();
    const member = await request(`/admin/api/groups/${orgaId}`, {
      method: 'POST', headers: { Cookie: admin, Origin: origin },
      body: new URLSearchParams({ intent: 'add-member', accountId: await sql("SELECT id FROM accounts WHERE nickname = 'Tina'") }),
    });
    assert.equal(member.status, 200, await member.clone().text());
    assert.deepEqual(await joined, {});
    assert.doesNotMatch(await (await catalogue(`/files/categories/${patches}`, tina)).text(), /Nur herunterladen/);

    assert.equal((await post(admin, `/${patches}`, { intent: 'grant', groupId: participantsId, access: 'none' })).status, 200);
    assert.equal((await post(admin, `/${patches}`, { intent: 'grant', groupId: orgaId, access: 'none' })).status, 200);
    assert.equal((await catalogue(`/files/categories/${patches}`, tina)).status, 404);
  });

  await t.test('Eine Kategorie mit Dateien bleibt; eine leere geht samt offenen Uploads.', async () => {
    await sql(`
      INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT ${patches}, name, gen_random_uuid(), 1500, 'application/zip', sha256(name::bytea), a.id
      FROM accounts a, (VALUES ('a.zip'), ('b.zip')) AS f(name) WHERE a.nickname = 'Admin';
    `);
    await expectError(await post(admin, `/${patches}`, { intent: 'delete' }), 409,
      'Die Kategorie enthält 2 Dateien und kann nicht gelöscht werden.');
    assert.deepEqual(await names(), ['Patches', 'Orga-Material']);
    assert.equal(await sql('SELECT count(*) FROM files'), '2');

    const upload = await request('/files/uploads', {
      method: 'POST', headers: { Cookie: admin, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId: material, name: 'halb.zip', size: 100, type: 'application/zip', lastModified: 0 }),
    });
    assert.equal(upload.status, 201, await upload.clone().text());
    assert.equal((await readdir(join(filesDir, 'partial'))).length, 1);

    const removed = nextChange();
    assert.equal((await post(admin, `/${material}`, { intent: 'delete' })).status, 200);
    assert.deepEqual(await removed, {});
    assert.deepEqual(await names(), ['Patches']);
    assert.equal(await sql('SELECT count(*) FROM upload_sessions'), '0');
    assert.deepEqual(await readdir(join(filesDir, 'partial')), []);

    const view = await (await request('/admin/files', { headers: { Cookie: admin } })).text();
    assert.match(view, /3,0 KB belegt · [^<]+ frei/);
  });
});
