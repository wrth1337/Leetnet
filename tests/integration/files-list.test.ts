import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FileListPage } from '../../src/domain/file-catalog';
import { setUpFiles } from '../fixtures/files-app';

// "Patches": Olga (Orga) uploads, Tina (Zuschauer) downloads, Nora has no group; "Intern" is only Orga's.
test('The file list comes page by page from the server, sorted, searched and filtered by permission.', async (t) => {
  const { sql, request, cookieOf, categoryId } = await setUpFiles(t);
  const cookies = { Admin: await cookieOf('Admin', 'Admin-Test-123'), Tina: await cookieOf('Tina'), Nora: await cookieOf('Nora') };
  await sql(`
    INSERT INTO file_categories (name) VALUES ('Intern');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, 'upload' FROM file_categories c, groups g WHERE c.name = 'Intern' AND g.name = 'Orga';
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id, uploaded_at)
      SELECT c.id, f.name, gen_random_uuid(), f.size, 'application/zip', sha256(f.name::bytea), a.id,
             TIMESTAMPTZ '2026-01-01 10:00:00+00' + f.minutes * interval '1 minute'
      FROM file_categories c, accounts a,
        (VALUES ('patch 10.zip', 30, 1), ('Patch 2.zip', 10, 2), ('Übersicht.png', 20, 1), ('100%_fertig.zip', 5, 3), ('Notiz.txt', 1, 4)) AS f(name, size, minutes)
      WHERE c.name = 'Patches' AND a.nickname = 'Olga';
    INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT c.id, 'geheim.zip', gen_random_uuid(), 1, 'application/zip', sha256('geheim'::bytea), a.id
      FROM file_categories c, accounts a WHERE c.name = 'Intern' AND a.nickname = 'Olga';
  `);
  const internal = await sql("SELECT id FROM file_categories WHERE name = 'Intern'");
  const list = async (who: keyof typeof cookies, query: string) =>
    request(`/files/list?${query}`, { headers: { Cookie: cookies[who] } });
  const names = async (who: keyof typeof cookies, query: string) => {
    const response = await list(who, query);
    assert.equal(response.status, 200);
    return await response.json() as FileListPage;
  };
  // Every page of a query, so that gaps and duplicates show.
  const walk = async (who: keyof typeof cookies, query: string, limit: number) => {
    const found: string[] = [];
    let after: string | null = null;
    let total: number | null = null;
    do {
      const page: FileListPage = await names(who, `${query}&limit=${limit}${after ? `&after=${encodeURIComponent(after)}` : ''}`);
      found.push(...page.files.map((file) => file.name));
      total ??= page.total;
      after = page.next;
    } while (after);
    return { found, total };
  };

  await t.test('The default is newest first; the first page states the total, the further ones do not.', async () => {
    const first = await names('Tina', `category=${categoryId}&limit=2`);
    assert.deepEqual(first.files.map((file) => file.name), ['Notiz.txt', '100%_fertig.zip']);
    assert.equal(first.total, 5);
    assert.ok(first.next);
    const second = await names('Tina', `category=${categoryId}&limit=2&after=${encodeURIComponent(first.next)}`);
    assert.equal(second.total, null);
    // 'patch 10.zip' and 'Übersicht.png' share their time; the name decides.
    assert.deepEqual(second.files.map((file) => file.name), ['Patch 2.zip', 'patch 10.zip']);
    assert.ok(second.files.every((file) => !('mark' in file) && file.mayChange === false));
  });

  await t.test('Every sorting runs through without gaps or duplicates; names sort case-insensitively and by numeric value.', async () => {
    const all = (sort: string, dir: string) => walk('Tina', `category=${categoryId}&sort=${sort}&dir=${dir}`, 2);
    assert.deepEqual((await all('name', 'asc')).found, ['100%_fertig.zip', 'Notiz.txt', 'Patch 2.zip', 'patch 10.zip', 'Übersicht.png']);
    assert.deepEqual((await all('name', 'desc')).found, ['Übersicht.png', 'patch 10.zip', 'Patch 2.zip', 'Notiz.txt', '100%_fertig.zip']);
    assert.deepEqual((await all('size', 'asc')).found, ['Notiz.txt', '100%_fertig.zip', 'Patch 2.zip', 'Übersicht.png', 'patch 10.zip']);
    // Equal values are decided by the name, ascending in both directions, also across pages.
    const byTime = await all('uploadedAt', 'desc');
    assert.deepEqual(byTime.found, ['Notiz.txt', '100%_fertig.zip', 'Patch 2.zip', 'patch 10.zip', 'Übersicht.png']);
    assert.equal(byTime.total, 5);
    const byName = ['100%_fertig.zip', 'Notiz.txt', 'Patch 2.zip', 'patch 10.zip', 'Übersicht.png'];
    assert.deepEqual((await all('uploader', 'asc')).found, byName);
    assert.deepEqual((await all('uploader', 'desc')).found, byName);
  });

  await t.test('The search matches substrings across all visible categories; wildcards are ordinary characters.', async () => {
    assert.deepEqual((await walk('Tina', 'q=PATCH&sort=name&dir=asc', 10)).found, ['Patch 2.zip', 'patch 10.zip']);
    assert.deepEqual((await walk('Tina', `q=${encodeURIComponent('%_')}`, 10)).found, ['100%_fertig.zip']);
    assert.deepEqual((await walk('Tina', 'q=%25', 10)).found, ['100%_fertig.zip']);
    assert.deepEqual((await walk('Tina', 'q=fehlt', 10)).found, []);
    // The admin reads the other category as well.
    assert.deepEqual((await walk('Admin', 'q=geheim', 10)).found, ['geheim.zip']);
    assert.deepEqual((await walk('Tina', 'q=geheim', 10)).found, []);
  });

  await t.test('An invisible category looks like an unknown one; without permission the list is empty.', async () => {
    assert.equal((await list('Tina', `category=${internal}`)).status, 404);
    assert.equal((await list('Tina', 'category=999999')).status, 404);
    assert.equal((await list('Nora', `category=${categoryId}`)).status, 404);
    assert.deepEqual((await names('Nora', 'q=patch')).files, []);
    assert.equal((await names('Admin', `category=${internal}`)).total, 1);
  });

  await t.test('Invalid requests, foreign cursors and a missing session are rejected.', async () => {
    for (const query of ['', 'q=%20', `category=${categoryId}&sort=path`, `category=${categoryId}&limit=501`, `category=${categoryId}&after=nonsense`]) {
      assert.equal((await list('Tina', query)).status, 400, query);
    }
    // A mark of the time sort does not fit the size sort.
    const page = await names('Tina', `category=${categoryId}&limit=1`);
    assert.equal((await list('Tina', `category=${categoryId}&sort=size&after=${encodeURIComponent(page.next!)}`)).status, 400);
    assert.equal((await request(`/files/list?category=${categoryId}`)).status, 401);
  });

  await t.test('If the area is switched off, the list does not answer.', async () => {
    await sql("UPDATE installation SET disabled_features = ARRAY['files']");
    assert.equal((await list('Tina', `category=${categoryId}`)).status, 403);
  });
});
