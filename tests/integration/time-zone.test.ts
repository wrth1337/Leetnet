import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Admins set the time zone, and entered and shown times follow it, also after a restart.', async (t) => {
  const app = await startInstalledWebApp(t, 'Admin-Test-123');
  const { installation: { sql }, request, login } = app;
  const hash = await hashPassword('Teilnehmer-Test-123');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Gast', 'Gast', 'Beispiel', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Gast'`);
  const cookieFor = async (nickname: string, password: string) => (await login(nickname, password)).headers.get('set-cookie')!.split(';', 1)[0]!;
  const participant = await cookieFor('Gast', 'Teilnehmer-Test-123');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const post = (path: string, cookie: string, fields: Record<string, string>, origin = app.origin) =>
    request(path, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: new URLSearchParams(fields) });
  const save = (cookie: string, timeZone: string, origin?: string) => post('/admin/api/time-zone', cookie, { timeZone }, origin);
  const stored = () => sql('SELECT time_zone FROM installation');
  const shownZone = async () => (await (await request('/schedule', { headers: { Cookie: participant } })).text()).match(/data-time-zone="([^"]+)"/)?.[1];
  const addItem = async (title: string) => {
    const response = await post('/schedule/items', admin, { title, startsAt: '2026-12-11T18:30', endsAt: '', location: '', description: '' });
    assert.equal(response.status, 201, await response.text());
    return sql(`SELECT to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') FROM schedule_items WHERE title = '${title}'`);
  };

  assert.equal(await stored(), 'Europe/Berlin');
  assert.equal(await shownZone(), 'Europe/Berlin');
  assert.equal(await addItem('Vorher'), '2026-12-11 17:30');

  assert.equal((await save(participant, 'Asia/Tokyo')).status, 403);
  assert.equal((await save(admin, 'Asia/Tokyo', 'http://example.invalid')).status, 403);
  const invalid = await save(admin, '+01:00');
  assert.equal(invalid.headers.get('location'), '/admin/settings?zone=invalid#time-zone');
  assert.equal(await stored(), 'Europe/Berlin');

  const saved = await save(admin, 'Asia/Tokyo');
  assert.equal(saved.headers.get('location'), '/admin/settings?zone=saved#time-zone');
  assert.equal(await stored(), 'Asia/Tokyo');
  assert.equal(await shownZone(), 'Asia/Tokyo');
  assert.equal(await addItem('Danach'), '2026-12-11 09:30');

  // Before any page is rendered, the new process already reads entered times in the stored zone.
  await app.restart();
  assert.equal(await addItem('Neustart'), '2026-12-11 09:30');
});
