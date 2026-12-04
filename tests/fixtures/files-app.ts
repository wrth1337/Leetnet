// An installation with a file category and the upload requests of its accounts, for the file tests.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from './web-app';

const password = 'Passwort-Dateien-1';

// "Patches": Orga uploads, Teilnehmer download. Accounts: Olga (Orga), Tina (Teilnehmer), Nora (no group).
// Abandoned uploads are swept every second.
export async function setUpFiles(t: TestContext, env: Record<string, string> = {}) {
  const app = await startInstalledWebApp(t, 'Admin-Test-123', {
    env: { LANTERN_UPLOAD_CHUNK_MB: '1', LANTERN_SESSION_SWEEP_SECONDS: '1', ...env },
  });
  const { installation: { sql }, request, login } = app;
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Olga', 'Olga', 'Ost', '${hash}'), ('Tina', 'Tina', 'Teil', '${hash}'), ('Nora', 'Nora', 'Nord', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga'), ('Zuschauer');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g
      WHERE (a.nickname, g.name) IN (('Olga', 'Orga'), ('Tina', 'Zuschauer'));
    INSERT INTO file_categories (name) VALUES ('Patches');
    INSERT INTO file_category_grants (category_id, group_id, access)
      SELECT c.id, g.id, CASE g.name WHEN 'Orga' THEN 'upload' ELSE 'download' END
      FROM file_categories c, groups g WHERE g.name IN ('Orga', 'Zuschauer');
  `);
  const categoryId = await sql('SELECT id FROM file_categories');

  const cookieOf = async (nickname: string, secret = password) => {
    const response = await login(nickname, secret);
    const cookie = response.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie, `Login of ${nickname} set no cookie`);
    return cookie;
  };

  // The upload requests of one account, as the browser sends them.
  const client = (headers: Record<string, string>) => {
    const send = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
      request(path, { ...init, headers: { ...headers, ...init.headers } });
    const create = (name: string, size: number) => send('/files/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categoryId, name, size, type: 'application/zip', lastModified: 1_700_000_000_000 }),
    });
    const chunk = (id: string, offset: number, data: Buffer) => send(`/files/uploads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/octet-stream', 'Upload-Offset': String(offset) },
      body: new Uint8Array(data),
    });
    const complete = (id: string) => send(`/files/uploads/${id}/complete`, { method: 'POST' });
    return { send, create, chunk, complete };
  };
  // The origin changes with a restart of the server.
  const as = async (nickname: string, secret?: string) => client({ Cookie: await cookieOf(nickname, secret), Origin: app.origin });

  const upload = async (user: ReturnType<typeof client>, name: string, content: Buffer) => {
    const created = await user.create(name, content.length);
    assert.equal(created.status, 201, await created.clone().text());
    const { id, chunkBytes } = await created.json() as { id: string; chunkBytes: number };
    for (let offset = 0; offset < content.length; offset += chunkBytes) {
      const sent = await user.chunk(id, offset, content.subarray(offset, offset + chunkBytes));
      assert.equal(sent.status, 200, await sent.clone().text());
    }
    const done = await user.complete(id);
    assert.equal(done.status, 201, await done.clone().text());
    return (await done.json() as { file: { id: string; url: string } }).file;
  };

  // A file of the given size, put into the storage directly where uploading is not what is tested.
  const storeFile = async (name: string, size: number, category: string = categoryId) => {
    const key = randomUUID();
    const handle = await open(join(app.filesDir, 'content', key), 'wx');
    try {
      await handle.truncate(size);
    } finally {
      await handle.close();
    }
    return sql(`
      INSERT INTO files (category_id, name, storage_key, size_bytes, mime_type, sha256, uploader_id)
        SELECT ${category}, '${name}', '${key}', ${size}, 'application/zip', sha256('${key}'), id
        FROM accounts WHERE nickname = 'Olga'
        RETURNING id`);
  };

  return { ...app, app, sql, categoryId, cookieOf, client, as, upload, storeFile };
}

// Peak resident memory of a process in bytes, since it was last reset.
export async function peakMemory(pid: number) {
  const status = await readFile(`/proc/${pid}/status`, 'utf8');
  return Number(status.match(/^VmHWM:\s+(\d+) kB$/m)![1]) * 1024;
}
