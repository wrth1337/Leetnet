import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { maximumPageImageBytes } from '../../src/domain/page-images';
import { photoJpeg, solidPng } from '../fixtures/images';
import { startInstalledWebApp } from '../fixtures/web-app';

// Anna and Berta write pages, Mia is in "Orga", Paul is in no further group.
async function setUp(t: Parameters<typeof startInstalledWebApp>[0], options?: { env: Record<string, string> }) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123', options);
  const hash = await hashPassword('Passwort-Test-1');
  await app.installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion'), ('Orga');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Beispiel', '${hash}'), ('Berta', 'Berta', 'Beispiel', '${hash}'),
      ('Mia', 'Mia', 'Beispiel', '${hash}'), ('Paul', 'Paul', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE (a.nickname <> 'Admin' AND g.name = 'Teilnehmer') OR (a.nickname IN ('Anna', 'Berta') AND g.name = 'Redaktion')
       OR (a.nickname = 'Mia' AND g.name = 'Orga');
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await app.login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const cookies = {
    admin: await cookieFor('Admin', 'Admin-Test-123'), anna: await cookieFor('Anna'),
    berta: await cookieFor('Berta'), mia: await cookieFor('Mia'), paul: await cookieFor('Paul'),
  };
  const save = (path: string, cookie: string, fields: Record<string, string>) => app.request(path, {
    method: 'POST', headers: { Cookie: cookie, Origin: app.origin }, body: new URLSearchParams(fields),
  });
  const createPage = async (cookie: string, fields: Record<string, string>) => {
    const response = await save('/pages', cookie, fields);
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json() as { id: string }).id;
  };
  const upload = (cookie: string, pageId: string | null, bytes: Uint8Array, name = 'bild.png', origin = app.origin) => {
    const body = new FormData();
    // The claimed type is a lie on purpose: only the bytes count.
    body.set('image', new File([Buffer.from(bytes)], name, { type: 'image/png' }));
    return app.request(`/pages/images${pageId === null ? '' : `?page=${pageId}`}`, {
      method: 'POST', headers: { Cookie: cookie, Origin: origin }, body,
    });
  };
  const added = async (response: Response) => {
    assert.equal(response.status, 201, await response.clone().text());
    return await response.json() as { id: string; width: number; height: number };
  };
  const read = (id: string, cookie: string, headers: Record<string, string> = {}) =>
    app.request(`/pages/images/${id}`, { headers: { Cookie: cookie, ...headers } });
  const count = () => app.installation.sql('SELECT count(*) FROM page_images');
  const contents = async () => (await readdir(join(app.filesDir, 'content'))).length;
  return { ...app, sql: app.installation.sql, cookies, createPage, save, upload, added, read, count, contents };
}

test('Page images follow the rights of their page.', async (t) => {
  const { sql, cookies, origin, createPage, upload, added, read, count, contents, request, save } = await setUp(t);
  const png = solidPng(200, 30, 30, 60, 30);
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const open = await createPage(cookies.anna, { title: 'Halle', body: 'Plan' });

  await t.test('Only who edits the page adds an image.', async () => {
    assert.equal((await upload(cookies.berta, open, png)).status, 403);
    assert.equal((await upload(cookies.paul, open, png)).status, 403);
    assert.equal((await upload(cookies.paul, null, png)).status, 403);
    assert.equal((await upload('', open, png)).status, 401);
    assert.equal((await upload(cookies.anna, open, png, 'a.png', 'http://example.invalid')).status, 403);
    assert.equal((await upload(cookies.anna, '999999', png)).status, 404);
    assert.equal((await upload(cookies.anna, 'x', png)).status, 404);
    assert.equal(await count(), '0');
    assert.equal(await contents(), 0);

    const own = await added(await upload(cookies.anna, open, png));
    assert.deepEqual([own.width, own.height], [60, 30]);
    await added(await upload(cookies.admin, open, png));
    assert.equal(await count(), '2');
    assert.equal(await contents(), 2);
  });

  await t.test('Only the bytes decide what an image is, up to 10 MiB.', async () => {
    const before = await count();
    const html = await upload(cookies.anna, open, Buffer.from('<!doctype html><script>alert(1)</script>'));
    assert.equal(html.status, 422);
    assert.equal((await html.json() as { reason: string }).reason, 'unsupported');
    assert.equal((await upload(cookies.anna, open, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'a.svg')).status, 422);
    const empty = await request(`/pages/images?page=${open}`, {
      method: 'POST', headers: { Cookie: cookies.anna, Origin: origin }, body: new FormData(),
    });
    assert.equal(empty.status, 422);
    const atLimit = Buffer.concat([png, Buffer.alloc(maximumPageImageBytes - png.length)]);
    const tooLarge = await upload(cookies.anna, open, Buffer.concat([atLimit, Buffer.alloc(1)]));
    assert.equal(tooLarge.status, 413);
    assert.equal((await tooLarge.json() as { reason: string }).reason, 'too-large');
    assert.equal(await count(), before);
    await added(await upload(cookies.anna, open, atLimit));
  });

  await t.test('A photo is delivered without its position, with the headers of an unchanging image.', async () => {
    const photo = await added(await upload(cookies.anna, open, photoJpeg({ width: 300, height: 200, orientation: 6 }), 'Grüße.jpg'));
    assert.deepEqual([photo.width, photo.height], [200, 300]);
    const response = await read(photo.id, cookies.paul);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cache-control'), 'private, max-age=31536000, immutable');
    assert.match(response.headers.get('vary') ?? '', /\bCookie\b/);
    assert.match(response.headers.get('content-disposition')!, /^inline; .*Gr%C3%BC%C3%9Fe\.jpg$/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(String(bytes.length), await sql(`SELECT size_bytes FROM page_images WHERE id = ${photo.id}`));
    assert.doesNotMatch(bytes.toString('latin1'), /Ort|GPS/);

    const etag = response.headers.get('etag')!;
    assert.equal((await read(photo.id, cookies.paul, { 'If-None-Match': etag })).status, 304);
    await sql(`INSERT INTO page_readers (page_id, group_id) VALUES (${open}, ${orga})`);
    assert.equal((await read(photo.id, cookies.paul, { 'If-None-Match': etag })).status, 404);
    assert.equal((await read(photo.id, '')).status, 401);
  });

  await t.test('A restricted page hides its images, also those of an open subpage.', async () => {
    const child = await createPage(cookies.anna, { title: 'Unterseite', body: 'Text' });
    await sql(`UPDATE pages SET parent_id = ${open} WHERE id = ${child};
      INSERT INTO page_readers (page_id, group_id) VALUES (${open}, ${orga}) ON CONFLICT DO NOTHING`);
    const image = await added(await upload(cookies.anna, child, png));
    for (const cookie of [cookies.anna, cookies.mia, cookies.admin]) assert.equal((await read(image.id, cookie)).status, 200);
    for (const cookie of [cookies.paul, cookies.berta]) assert.equal((await read(image.id, cookie)).status, 404);
    // Not readable is as missing as a page that does not exist.
    assert.equal((await upload(cookies.berta, open, png)).status, 404);
  });

  await t.test('An image for a new page is the uploader’s alone until the page takes it.', async () => {
    const mine = await added(await upload(cookies.anna, null, png));
    const other = await added(await upload(cookies.berta, null, png));
    const unused = await added(await upload(cookies.anna, null, png));
    assert.equal((await read(mine.id, cookies.anna)).status, 200);
    assert.equal((await read(mine.id, cookies.admin)).status, 404);
    assert.equal((await read(mine.id, cookies.mia)).status, 404);

    const page = await createPage(cookies.anna, { title: 'Neu', body: `![a](image:${mine.id}){small} ![b](image:${other.id})` });
    const pageOf = (id: string) => sql(`SELECT coalesce(page_id::text, 'none') FROM page_images WHERE id = ${id}`);
    assert.equal(await pageOf(mine.id), page);
    assert.equal(await pageOf(other.id), 'none');
    assert.equal(await pageOf(unused.id), 'none');
    assert.equal((await read(mine.id, cookies.paul)).status, 200);
    assert.equal((await read(other.id, cookies.paul)).status, 404);

    // A reference added later is taken over when the page is saved again.
    const update = await save(`/pages/${page}/update`, cookies.anna, { version: await sql(`SELECT version FROM pages WHERE id = ${page}`), title: 'Neu', body: `![c](image:${unused.id})` });
    assert.equal(update.status, 200, await update.clone().text());
    assert.equal(await pageOf(unused.id), page);
    assert.equal(await pageOf(other.id), 'none');
  });

  await t.test('Deleting the page removes its images and their contents.', async () => {
    const page = await createPage(cookies.anna, { title: 'Weg', body: 'Text' });
    const image = await added(await upload(cookies.anna, page, png));
    const [rows, files] = [Number(await count()), await contents()];
    assert.equal((await save(`/admin/api/pages/${page}`, cookies.admin, { intent: 'delete' })).status, 200);
    assert.equal((await read(image.id, cookies.admin)).status, 404);
    assert.equal(Number(await count()), rows - 1);
    assert.equal(await contents(), files - 1);
  });
});

test('Images unused for a day are removed.', async (t) => {
  const { sql, cookies, createPage, upload, added, save, contents } = await setUp(t, { env: { LEETNET_SESSION_SWEEP_SECONDS: '1' } });
  const png = solidPng(10, 20, 30);
  const page = await createPage(cookies.anna, { title: 'Halle', body: 'Plan' });
  const add = async (pageId: string | null) => (await added(await upload(cookies.anna, pageId, png))).id;
  const [named, removed, recent, , freshDraft] = [await add(page), await add(page), await add(page), await add(null), await add(null)];
  assert.equal((await save(`/pages/${page}/update`, cookies.anna, { version: '1', title: 'Halle', body: `![Plan](image:${named})` })).status, 200);
  const ids = () => sql("SELECT string_agg(id::text, ',' ORDER BY id) FROM page_images");
  const until = async (expected: string[]) => {
    for (let tries = 0; await ids() !== expected.join(',') && tries < 100; tries++) await new Promise((done) => setTimeout(done, 100));
    assert.equal(await ids(), expected.join(','));
  };
  const longAgo = "CURRENT_TIMESTAMP - interval '25 hours'";

  // An image without a page goes a day after its upload. A page saved just now keeps every image.
  await sql(`UPDATE page_images SET uploaded_at = ${longAgo} WHERE id <> ALL('{${recent},${freshDraft}}'::bigint[])`);
  await until([named, removed, recent, freshDraft]);
  assert.equal(await contents(), 4);

  // A day after the save, what the text no longer names goes, unless it was uploaded since.
  await sql(`UPDATE pages SET updated_at = ${longAgo} WHERE id = ${page}`);
  await until([named, recent, freshDraft]);
  assert.equal(await contents(), 3);
});
