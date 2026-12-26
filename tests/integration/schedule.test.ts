import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import type { Schedule } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Only those with the permission maintain the programme; changes reach every connection after saving.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Plan-1');
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Tina', 'Tina', 'Teilnehmer', '${hash}'), ('Otto', 'Otto', 'Orga', '${hash}');
    INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Otto' AND g.name = 'Orga';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname IN ('Tina', 'Otto');
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'schedule.manage' FROM groups WHERE name = 'Orga';
  `);

  const signIn = async (nickname: string) => {
    const Cookie = (await login(nickname, 'Passwort-Plan-1')).headers.getSetCookie()[0]!.split(';')[0]!;
    return {
      Cookie,
      post: (path: string, fields: Record<string, string>, from = origin) => {
        const body = new FormData();
        for (const [name, value] of Object.entries(fields)) body.set(name, value);
        return request(path, { method: 'POST', headers: { Cookie, Origin: from }, body });
      },
      schedule: async () => await (await request('/schedule/list', { headers: { Cookie } })).json() as Schedule,
    };
  };
  const [tina, otto] = [await signIn('Tina'), await signIn('Otto')];

  const socket = io(origin, {
    transports: ['websocket'], extraHeaders: { Cookie: tina.Cookie, Origin: origin }, reconnection: false, forceNew: true,
  });
  t.after(() => socket.disconnect());
  await new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
  // What the database holds at the moment the signal arrives.
  const nextChange = () => new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No schedule:changed event arrived.')), 5_000);
    socket.once('schedule:changed', () => {
      clearTimeout(timer);
      sql("SELECT COALESCE(string_agg(title, ',' ORDER BY starts_at, id), '') FROM schedule_items").then(resolve, reject);
    });
  });
  const count = () => sql('SELECT count(*) FROM schedule_items');

  const pizza = {
    title: 'Pizza', startsAt: '2026-12-11T18:00', endsAt: '2026-12-11T19:00', location: 'Foyer', description: '',
  };

  // Without the right, from a foreign page or without a session nothing is stored.
  assert.equal((await tina.post('/schedule/items', pizza)).status, 403);
  assert.equal((await otto.post('/schedule/items', pizza, 'http://evil.example')).status, 403);
  const anonymous = new FormData();
  for (const [name, value] of Object.entries(pizza)) anonymous.set(name, value);
  assert.equal((await request('/schedule/items', { method: 'POST', headers: { Origin: origin }, body: anonymous })).status, 401);
  assert.equal((await request('/schedule/list')).status, 401);
  assert.equal(await count(), '0');

  // Invalid input says what is wrong.
  const early = await otto.post('/schedule/items', { ...pizza, endsAt: '2026-12-11T17:00' });
  assert.equal(early.status, 422);
  assert.equal((await early.json() as { error: string }).error, 'Das Ende darf nicht vor dem Beginn liegen.');
  assert.equal((await otto.post('/schedule/items', { ...pizza, title: ' ' })).status, 422);
  assert.equal((await otto.post('/schedule/items', { ...pizza, startsAt: '' })).status, 422);
  assert.equal(await count(), '0');

  const announced = nextChange();
  const created = await otto.post('/schedule/items', pizza);
  assert.equal(created.status, 201);
  const { id } = await created.json() as { id: string };
  assert.equal(await announced, 'Pizza');

  const seen = await tina.schedule();
  assert.equal(seen.canManage, false);
  assert.ok(!Number.isNaN(Date.parse(seen.now)));
  assert.deepEqual(seen.items, [{
    id, title: 'Pizza', startsAt: '2026-12-11T17:00:00.000Z', endsAt: '2026-12-11T18:00:00.000Z',
    location: 'Foyer', description: '', version: 1,
  }]);
  assert.equal((await otto.schedule()).canManage, true);

  // Changing and deleting need the same right.
  assert.equal((await tina.post(`/schedule/items/${id}`, { intent: 'update', ...pizza, title: 'Nudeln' })).status, 403);
  assert.equal((await tina.post(`/schedule/items/${id}`, { intent: 'delete' })).status, 403);
  assert.equal((await otto.post(`/schedule/items/${id}`, { intent: 'update', version: '1', ...pizza, endsAt: '2026-12-11T17:00' })).status, 422);
  assert.equal(await sql('SELECT title FROM schedule_items'), 'Pizza');

  const moved = nextChange();
  const update = { intent: 'update', version: '1', ...pizza, title: 'Pizza (später)', startsAt: '2026-12-11T20:00', endsAt: '', location: '' };
  assert.equal((await otto.post(`/schedule/items/${id}`, update)).status, 200);
  assert.equal(await moved, 'Pizza (später)');
  assert.equal((await tina.schedule()).items[0]!.endsAt, null);
  assert.equal((await tina.schedule()).items[0]!.location, null);

  // Both loaded the item before: a time change on top of the old version must not take the new location away again.
  const loaded = { intent: 'update', version: '2', ...pizza, location: '' };
  assert.equal((await otto.post(`/schedule/items/${id}`, { ...loaded, location: 'Bühne' })).status, 200);
  const late = await otto.post(`/schedule/items/${id}`, { ...loaded, startsAt: '2026-12-11T21:00', endsAt: '' });
  assert.equal(late.status, 409);
  const conflict = await late.json() as { reason: string; version: number; changedBy: string; current: { location: string } };
  assert.deepEqual([conflict.reason, conflict.version, conflict.changedBy, conflict.current.location], ['version-conflict', 3, 'Otto', 'Bühne']);
  assert.equal(await sql(`SELECT location || '|' || version FROM schedule_items`), 'Bühne|3');
  assert.equal((await otto.post(`/schedule/items/${id}`, { intent: 'update', ...pizza })).status, 422);
  // Sending what is stored already, e.g. again after a lost answer, is no conflict.
  assert.equal((await otto.post(`/schedule/items/${id}`, { ...loaded, location: 'Bühne' })).status, 200);
  assert.equal(await sql('SELECT version FROM schedule_items'), '3');
  const both = await Promise.all(['A', 'B'].map((title) => otto.post(`/schedule/items/${id}`, { ...loaded, version: '3', title })));
  assert.deepEqual(both.map((response) => response.status).sort(), [200, 409]);

  // The right is read on every request, so taking it away applies at once, and open programmes are told to load again.
  const Cookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const orga = await sql("SELECT id FROM groups WHERE name = 'Orga'");
  const asAdmin = async (fields: Record<string, string>) => {
    const signalled = nextChange();
    const response = await request(`/admin/api/groups/${orga}`, {
      method: 'POST', headers: { Cookie, Origin: origin }, body: new URLSearchParams(fields),
    });
    assert.equal(response.status, 200);
    await signalled;
  };
  await asAdmin({ intent: 'revoke', action: 'schedule.manage' });
  assert.equal((await otto.post(`/schedule/items/${id}`, { intent: 'delete' })).status, 403);
  await asAdmin({ intent: 'grant', action: 'schedule.manage' });

  // Joining or leaving a group with the right is signalled to that account.
  const tinaId = await sql("SELECT id FROM accounts WHERE nickname = 'Tina'");
  await asAdmin({ intent: 'add-member', accountId: tinaId });
  assert.equal((await tina.schedule()).canManage, true);
  await asAdmin({ intent: 'remove-member', accountId: tinaId });
  assert.equal((await tina.schedule()).canManage, false);

  const removed = nextChange();
  assert.equal((await otto.post(`/schedule/items/${id}`, { intent: 'delete' })).status, 200);
  assert.equal(await removed, '');
  assert.equal((await otto.post(`/schedule/items/${id}`, { intent: 'delete' })).status, 404);
  assert.equal((await otto.post(`/schedule/items/${id}`, { ...update })).status, 404);
  assert.equal((await otto.post('/schedule/items/abc', { intent: 'delete' })).status, 404);

  // The database itself refuses an end before the start.
  await assert.rejects(sql(`
    INSERT INTO schedule_items (title, starts_at, ends_at, author_id)
    SELECT 'Falsch', '2026-12-11 18:00+01', '2026-12-11 17:00+01', id FROM accounts WHERE nickname = 'Otto'
  `));
});
