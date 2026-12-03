import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Angemeldete Konten kommentieren aktive Ankündigungen und löschen eigene; die Ankündigungsgruppe löscht jeden Kommentar.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Küche');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'announcements.publish' FROM groups WHERE name = 'Küche';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Koch', 'Kai', 'Beispiel', '${hash}'), ('Gast', 'Gerda', 'Beispiel', '${hash}'), ('Zweit', 'Zora', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g WHERE a.nickname = 'Koch' AND g.name = 'Küche';
    INSERT INTO announcements (author_id, title, body)
    SELECT initial_admin_id, title, 'Text' FROM installation, (VALUES ('Pizza'), ('Turnier')) AS entry(title);
  `);
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') =>
    (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const [koch, gast, zweit] = [await cookieFor('Koch'), await cookieFor('Gast'), await cookieFor('Zweit')];
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const id = await installation.sql("SELECT id FROM announcements WHERE title = 'Pizza'");
  const otherId = await installation.sql("SELECT id FROM announcements WHERE title = 'Turnier'");
  const gastId = await installation.sql("SELECT id FROM accounts WHERE nickname = 'Gast'");

  const post = (path: string, cookie: string | null, fields: Record<string, string> = {}, withOrigin = true) =>
    request(path, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const comment = async (cookie: string, body: string) => {
    const response = await post(`/announcements/${id}/comments`, cookie, { body });
    assert.equal(response.status, 200);
    return (await response.json() as { id: string }).id;
  };
  const remove = (commentId: string, cookie: string | null, announcementId = id) =>
    post(`/announcements/${announcementId}/comments/${commentId}/delete`, cookie);
  const count = () => installation.sql('SELECT count(*) FROM announcement_comments');
  const read = async (path: string) => (await (await request(path, { headers: { Cookie: gast } })).text()).replaceAll('<!-- -->', '');

  // Without a session, from a foreign origin, with an invalid text or an unknown announcement nothing is stored.
  assert.equal((await post(`/announcements/${id}/comments`, null, { body: 'Hallo' })).status, 401);
  assert.equal((await post(`/announcements/${id}/comments`, gast, { body: 'Hallo' }, false)).status, 403);
  assert.equal((await post(`/announcements/${id}/comments`, gast, { body: '  \n ' })).status, 422);
  assert.equal((await post(`/announcements/${id}/comments`, gast, { body: 'a'.repeat(1001) })).status, 422);
  assert.equal((await post(`/announcements/${id}/comments`, gast)).status, 422);
  assert.equal((await post('/announcements/99999/comments', gast, { body: 'Hallo' })).status, 404);
  assert.equal(await count(), '0');

  const first = await comment(gast, '  Zwei Margherita, siehe https://pizza.lan/karte \n');
  const second = await comment(zweit, 'Für mich auch.');
  const third = await comment(gast, 'Noch eine Cola.');
  assert.equal(await installation.sql(`SELECT author_id || ':' || body FROM announcement_comments WHERE id = ${first}`),
    `${gastId}:Zwei Margherita, siehe https://pizza.lan/karte`);
  const detail = await read(`/announcements/${id}`);
  assert.match(detail, /Kommentare \(3\)/);
  assert.match(detail, /href="https:\/\/pizza\.lan\/karte"/);
  assert.ok(detail.indexOf('Zwei Margherita') < detail.indexOf('Für mich auch.'));
  assert.ok(detail.indexOf('Für mich auch.') < detail.indexOf('Noch eine Cola.'));
  assert.match(await read('/'), /3 Kommentare/);

  // Foreign comments stay unless the account may manage announcements; the address must match the announcement.
  assert.equal((await remove(second, gast)).status, 403);
  assert.equal((await remove(first, null)).status, 401);
  assert.equal((await remove(first, gast, otherId)).status, 404);
  assert.equal(await count(), '3');
  assert.equal((await remove(first, gast)).status, 200);
  assert.equal((await remove(first, gast)).status, 404);
  assert.equal((await remove(second, koch)).status, 200);
  assert.equal((await remove(third, admin)).status, 200);
  assert.equal(await count(), '0');

  // A withdrawn announcement keeps showing its comments but takes no new ones; own comments stay deletable.
  const kept = await comment(gast, 'Bleibt sichtbar.');
  await installation.sql(`UPDATE announcements SET withdrawn_at = CURRENT_TIMESTAMP WHERE id = ${id}`);
  assert.equal((await post(`/announcements/${id}/comments`, gast, { body: 'Zu spät' })).status, 409);
  assert.equal(await count(), '1');
  const withdrawn = await read(`/announcements/${id}`);
  assert.match(withdrawn, /Bleibt sichtbar\./);
  assert.match(withdrawn, /Neue Kommentare sind nicht möglich\./);

  // A comment is own content: the account cannot be deleted and keeps its session.
  const deleteAccount = () => post(`/admin/api/participants/${gastId}`, admin, { intent: 'delete' });
  const refused = await deleteAccount();
  assert.equal(refused.status, 409);
  assert.equal((await refused.json() as { reason?: string }).reason, 'has-content');
  assert.equal((await request('/account', { headers: { Cookie: gast } })).status, 200);
  assert.equal((await remove(kept, gast)).status, 200);
  assert.equal((await deleteAccount()).status, 200);

  // Deleting an announcement takes its comments with it.
  await installation.sql(`INSERT INTO announcement_comments (announcement_id, author_id, body)
    SELECT ${otherId}, id, 'Dabei' FROM accounts WHERE nickname = 'Zweit'`);
  assert.equal((await post(`/admin/api/announcements/${otherId}`, admin, { intent: 'delete' })).status, 200);
  assert.equal(await count(), '0');
});
