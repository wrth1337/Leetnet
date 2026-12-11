import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Die Standardgruppen erscheinen in der Sprache des Betrachters, bis die Teilnehmergruppe umbenannt wird; Systemnamen sind gesperrt.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const response = await login('Admin', 'Admin-Test-123');
  const cookie = response.headers.get('set-cookie')!.split(';', 1)[0]!;
  const participantsId = await installation.sql('SELECT participant_group_id FROM installation');
  const adminGroupId = await installation.sql('SELECT admin_group_id FROM installation');
  const send = (path: string, fields: Record<string, string>, language: 'de' | 'en' = 'de') => request(path, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: origin, 'Accept-Language': language },
    body: new URLSearchParams(fields),
  });
  const rename = (name: string, language: 'de' | 'en' = 'de') => send(`/admin/api/groups/${participantsId}`, { intent: 'rename', name }, language);
  const groupsPage = async (language: 'de' | 'en') =>
    (await request('/admin/permissions/groups', { headers: { Cookie: cookie, 'Accept-Language': language } })).text();

  // Both default groups carry the mark; a group of its own does not.
  assert.equal(await installation.sql("SELECT string_agg(default_name::text, ',' ORDER BY id) FROM groups"), 'true,true');
  await installation.sql("INSERT INTO groups (name) VALUES ('Crew')");
  assert.equal(await installation.sql("SELECT default_name FROM groups WHERE name = 'Crew'"), 'f');

  // The stored name stays German; the page shows the name of the viewer's language.
  assert.match(await groupsPage('en'), /data-color="\w+">Participants<\/span>/);
  assert.doesNotMatch(await groupsPage('en'), /data-color="\w+">Teilnehmer<\/span>/);
  assert.match(await groupsPage('de'), /data-color="\w+">Teilnehmer<\/span>/);
  assert.equal(await installation.sql(`SELECT name FROM groups WHERE id = ${participantsId}`), 'Teilnehmer');

  // The names of both languages are taken, whatever the case, for new and for renamed groups.
  for (const name of ['Participants', 'participants', 'TEILNEHMER', 'Admin', 'admin']) {
    const created = await send('/admin/api/groups', { name }, 'en');
    assert.equal(created.status, 409, `create ${name}`);
    assert.equal((await created.json() as { error: string }).error, 'This name is reserved for a default group. Choose another one.');
    const renamed = await rename(name);
    assert.equal(renamed.status, 409, `rename to ${name}`);
  }
  const german = await send('/admin/api/groups', { name: 'Participants' });
  assert.equal((await german.json() as { error: string }).error, 'Dieser Name ist für eine Standardgruppe reserviert. Wähle einen anderen.');
  assert.equal(await installation.sql(`SELECT default_name FROM groups WHERE id = ${participantsId}`), 't');

  // The admin group cannot be renamed at all.
  assert.equal((await send(`/admin/api/groups/${adminGroupId}`, { intent: 'rename', name: 'Orga-Team' })).status, 409);

  // A free name renames the group and ends the translation: it now shows the name the admin gave it.
  assert.equal((await rename('Stammcrew')).status, 200);
  assert.equal(await installation.sql(`SELECT default_name FROM groups WHERE id = ${participantsId}`), 'f');
  assert.match(await groupsPage('en'), /data-color="\w+">Stammcrew<\/span>/);
  assert.doesNotMatch(await groupsPage('en'), /data-color="\w+">Participants<\/span>/);
  // The old names are free again for the renamed group's former name only through the rules above, not by being unused.
  assert.equal((await send('/admin/api/groups', { name: 'Teilnehmer' })).status, 409);
  assert.equal(await installation.sql("SELECT default_name FROM groups WHERE name = 'admin' OR name = 'Admin'"), 't');
});
