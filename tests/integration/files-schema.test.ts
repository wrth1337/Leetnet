import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

// SQLSTATE codes PostgreSQL reports for the file storage constraints.
const unique = { code: '23505' };
const check = { code: '23514' };
const foreignKey = { code: '23503' };

// 20 GiB, slightly above the 20 GB per file the product plan requires.
const twentyGigabytes = '21474836480';
const checksum = (n: number) => `decode(repeat('${n.toString(16).padStart(2, '0')}', 32), 'hex')`;
const storageKey = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// File.lastModified of the chosen file in milliseconds, kept exactly for matching a file chosen again.
const lastModified = 1764849600123;

test('Das Dateischema sichert Kategorien, Freigaben, Dateien und Upload-Sitzungen in PostgreSQL ab.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const { sql } = installation;
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Arndt', 'test-hash'), ('Ben', 'Ben', 'Berg', 'test-hash'), ('Cleo', 'Cleo', 'Claus', 'test-hash');
    INSERT INTO groups (name) VALUES ('Orga'), ('Küche');
  `);
  const anna = await sql("SELECT id FROM accounts WHERE nickname = 'Anna'");
  const ben = await sql("SELECT id FROM accounts WHERE nickname = 'Ben'");
  const cleo = await sql("SELECT id FROM accounts WHERE nickname = 'Cleo'");
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const kitchen = await sql("SELECT id FROM groups WHERE name = 'Küche'");
  const category = (name: string) => `(SELECT id FROM file_categories WHERE name = '${name}')`;
  const insertFile = (values: { category?: string; name?: string; key: number; size?: string; mime?: string; sha?: string; uploader?: string }) =>
    `INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id) VALUES (
      ${values.category ?? category('Patches')}, '${values.name ?? 'patch.zip'}', '${storageKey(values.key)}',
      ${values.size ?? '1024'}, '${values.mime ?? 'application/zip'}', ${values.sha ?? checksum(values.key)}, ${values.uploader ?? anna})`;
  const insertUpload = (values: { category?: string; account?: string; key: number; size?: string; received?: string; name?: string }) =>
    `INSERT INTO upload_sessions (account_id, category_id, file_name, mime_type, storage_key, source_last_modified, declared_size, received_bytes)
      VALUES (${values.account ?? anna}, ${values.category ?? category('Patches')}, '${values.name ?? 'spiel.zip'}', 'application/zip',
      '${storageKey(values.key)}', to_timestamp(${lastModified} / 1000.0), ${values.size ?? '2048'}, ${values.received ?? '0'})`;

  await t.test('Kategorienamen sind ohne Groß-/Kleinschreibung eindeutig; neue Kategorien stehen hinten.', async () => {
    await sql("INSERT INTO file_categories (name) VALUES ('Patches'); INSERT INTO file_categories (name) VALUES ('Orga-Material')");
    await assert.rejects(sql("INSERT INTO file_categories (name) VALUES ('PATCHES')"), unique);
    await assert.rejects(sql("INSERT INTO file_categories (name) VALUES ('   ')"), check);
    await assert.rejects(sql(`INSERT INTO file_categories (name) VALUES ('${'x'.repeat(81)}')`), check);
    await sql("INSERT INTO file_categories (name) VALUES ('Spiele')");
    assert.equal(await sql('SELECT string_agg(name, \',\' ORDER BY position) FROM file_categories'), 'Patches,Orga-Material,Spiele');
  });

  await t.test('Je Gruppe gibt es eine Freigabe zum Herunterladen oder Hochladen.', async () => {
    await sql(`INSERT INTO file_category_grants (category_id, group_id, access) VALUES
      (${category('Patches')}, ${orga}, 'upload'), (${category('Patches')}, ${kitchen}, 'download')`);
    await assert.rejects(sql(`INSERT INTO file_category_grants (category_id, group_id, access) VALUES (${category('Patches')}, ${orga}, 'download')`), unique);
    await assert.rejects(sql(`UPDATE file_category_grants SET access = 'upload-only' WHERE group_id = ${kitchen}`), check);
    await assert.rejects(sql(`INSERT INTO file_category_grants (category_id, group_id, access) VALUES (${category('Spiele')}, ${orga}, NULL)`), { code: '23502' });
    assert.equal(
      await sql('SELECT string_agg(g.name || \':\' || f.access, \',\' ORDER BY g.name) FROM file_category_grants f JOIN groups g ON g.id = f.group_id'),
      'Küche:download,Orga:upload',
    );
  });

  await t.test('Größe und angekündigte Größe speichern den 20-GB-Grenzwert exakt.', async () => {
    await sql(insertFile({ key: 1, name: 'riesig.zip', size: twentyGigabytes }));
    await sql(insertUpload({ key: 2, size: twentyGigabytes, received: twentyGigabytes }));
    assert.equal(await sql(`SELECT size_bytes FROM files WHERE storage_key = '${storageKey(1)}'`), twentyGigabytes);
    assert.equal(
      await sql(`SELECT declared_size || '/' || received_bytes FROM upload_sessions WHERE storage_key = '${storageKey(2)}'`),
      `${twentyGigabytes}/${twentyGigabytes}`,
    );
    await assert.rejects(sql(insertUpload({ key: 3, size: twentyGigabytes, received: '21474836481' })), check);
    await assert.rejects(sql(insertUpload({ key: 3, received: '-1' })), check);
    await assert.rejects(sql(insertUpload({ key: 3, size: '-1' })), check);
    await assert.rejects(sql(insertFile({ key: 3, size: '-1' })), check);
    await sql(`DELETE FROM upload_sessions WHERE storage_key = '${storageKey(2)}'`);
  });

  await t.test('Dateien brauchen gültigen Namen, MIME-Typ, SHA-256 und eine eigene Speicherkennung.', async () => {
    await assert.rejects(sql(insertFile({ key: 10, sha: "decode('abcd', 'hex')" })), check);
    await assert.rejects(sql(insertFile({ key: 10, mime: 'Application/Zip' })), check);
    await assert.rejects(sql(insertFile({ key: 10, mime: 'text/plain; charset=utf-8' })), check);
    await assert.rejects(sql(insertFile({ key: 10, name: '../geheim.txt' })), check);
    await assert.rejects(sql(insertFile({ key: 10, name: "zeile' || chr(10) || 'umbruch" })), check);
    await assert.rejects(sql(insertFile({ key: 10, name: '   ' })), check);
    await assert.rejects(sql(insertUpload({ key: 10, name: 'a/b.zip' })), check);
    // The storage key is the identity on disk; the display name may repeat.
    await assert.rejects(sql(insertFile({ key: 1, name: 'anders.zip' })), unique);
    await sql(insertFile({ key: 11, name: 'Übersicht (final).pdf', mime: 'application/pdf' }));
    await sql(insertFile({ key: 12, name: 'Übersicht (final).pdf', mime: 'application/pdf', uploader: ben }));
    assert.equal(await sql("SELECT count(*) FROM files WHERE name = 'Übersicht (final).pdf'"), '2');
  });

  await t.test('Eine Upload-Sitzung ist nie ein Katalogeintrag; erst der Abschluss macht sie zur Datei.', async () => {
    await sql(insertUpload({ key: 20, account: cleo, name: 'karte.png', size: '4096', received: '1024' }));
    // Name, size and modification time identify the file to continue with after a reload, to the millisecond.
    assert.equal(
      await sql(`SELECT file_name || ':' || declared_size || ':' || (extract(epoch FROM source_last_modified) * 1000)::bigint
        FROM upload_sessions WHERE storage_key = '${storageKey(20)}'`),
      `karte.png:4096:${lastModified}`,
    );
    await assert.rejects(sql(`UPDATE upload_sessions SET source_last_modified = NULL WHERE storage_key = '${storageKey(20)}'`), { code: '23502' });
    const catalog = () => sql(`SELECT count(*) FROM files WHERE category_id = ${category('Patches')}`);
    assert.equal(await catalog(), '3');
    assert.equal(await sql(`SELECT count(*) FROM files WHERE storage_key = '${storageKey(20)}'`), '0');
    // Finishing: the session is removed and the file inserted in one transaction, with the session's storage key.
    await sql(`WITH done AS (DELETE FROM upload_sessions WHERE storage_key = '${storageKey(20)}' AND received_bytes = declared_size
        RETURNING category_id, file_name, storage_key, declared_size, mime_type, account_id)
      INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT category_id, file_name, storage_key, declared_size, mime_type, ${checksum(20)}, account_id FROM done`);
    assert.equal(await catalog(), '3', 'an incomplete upload must not be finished');
    await sql(`UPDATE upload_sessions SET received_bytes = declared_size, last_activity_at = CURRENT_TIMESTAMP WHERE storage_key = '${storageKey(20)}'`);
    await sql(`WITH done AS (DELETE FROM upload_sessions WHERE storage_key = '${storageKey(20)}' AND received_bytes = declared_size
        RETURNING category_id, file_name, storage_key, declared_size, mime_type, account_id)
      INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
      SELECT category_id, file_name, storage_key, declared_size, mime_type, ${checksum(20)}, account_id FROM done`);
    assert.equal(await catalog(), '4');
    assert.equal(await sql(`SELECT count(*) FROM upload_sessions WHERE storage_key = '${storageKey(20)}'`), '0');
    assert.equal(await sql(`SELECT name || ':' || size_bytes || ':' || uploader_id FROM files WHERE storage_key = '${storageKey(20)}'`), `karte.png:4096:${cleo}`);
  });

  await t.test('Ein Upload ergibt höchstens eine Datei; Dateien ohne bekannten Upload bleiben erlaubt.', async () => {
    const uploadId = '00000000-0000-4000-8000-0000000000aa';
    await sql(`UPDATE files SET upload_id = '${uploadId}' WHERE storage_key = '${storageKey(20)}'`);
    await assert.rejects(sql(`UPDATE files SET upload_id = '${uploadId}' WHERE storage_key = '${storageKey(11)}'`), unique);
    assert.equal(await sql('SELECT count(*) FROM files WHERE upload_id IS NULL'), '3');
  });

  await t.test('Nur leere Kategorien lassen sich löschen; Freigaben und offene Uploads gehen mit.', async () => {
    await assert.rejects(sql(`DELETE FROM file_categories WHERE id = ${category('Patches')}`), foreignKey);
    await sql(`INSERT INTO file_category_grants (category_id, group_id, access) VALUES (${category('Spiele')}, ${orga}, 'upload');
      ${insertUpload({ key: 30, category: category('Spiele'), account: ben })}`);
    await sql(`DELETE FROM file_categories WHERE id = ${category('Spiele')}`);
    assert.equal(
      await sql(`SELECT (SELECT count(*) FROM file_category_grants) || '/' || (SELECT count(*) FROM upload_sessions)`),
      '2/0',
    );
  });

  await t.test('Gruppen- und Kontolöschung über die Verwaltung beachten Freigaben, Dateien und Upload-Sitzungen.', async () => {
    const response = await login('Admin', 'Admin-Test-123');
    assert.equal(response.status, 303);
    const admin = response.headers.get('set-cookie')!.split(';', 1)[0]!;
    const act = (resource: string, id: string) => request(`/admin/api/${resource}/${id}`, {
      method: 'POST',
      headers: { Cookie: admin, Origin: origin },
      body: new URLSearchParams({ intent: 'delete' }),
    });

    // A deleted group takes its category grants along.
    assert.equal((await act('groups', kitchen)).status, 200);
    assert.equal(await sql(`SELECT string_agg(group_id::text, ',') FROM file_category_grants`), orga);

    // An uploader keeps the account and the files.
    const refused = await act('participants', anna);
    assert.equal(refused.status, 409);
    assert.equal((await refused.json() as { reason?: string }).reason, 'has-content');
    assert.equal(await sql(`SELECT count(*) FROM files WHERE uploader_id = ${anna}`), '2');

    // An account with only an open upload is deleted together with it.
    await sql(insertUpload({ key: 40, account: await sql("INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Dora', 'Dora', 'Dahl', 'test-hash') RETURNING id") }));
    const dora = await sql("SELECT id FROM accounts WHERE nickname = 'Dora'");
    assert.equal((await act('participants', dora)).status, 200);
    assert.equal(await sql(`SELECT count(*) FROM upload_sessions WHERE account_id = ${dora}`), '0');
  });
});
