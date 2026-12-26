import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData, TournamentList } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { currentVersion } from '../fixtures/tournament-version';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Turnier-1';

// A wall clock time in Berlin, so many hours from now.
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Only those with the permission run tournaments; sign-up is possible until the end and never above the maximum.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Tina', 'Uwe', 'Vera'];
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ${nicknames.map((name) => `('${name}', '${name}', 'Test', '${hash}')`).join(', ')};
    INSERT INTO groups (name) VALUES ('Leitung');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, g.id FROM accounts a, groups g WHERE a.nickname = 'Otto' AND g.name = 'Leitung';
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
    INSERT INTO group_grants (group_id, action_key) SELECT id, 'tournaments.manage' FROM groups WHERE name = 'Leitung';
  `);
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);

  const signIn = async (nickname: string) => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const post = (path: string, fields: Record<string, string>, from = origin) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: from }, body });
    };
    return {
      Cookie,
      post,
      act: async (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...await currentVersion(sql, id, intent), ...fields }),
      list: async () => await (await request('/tournaments/list', { headers: { Cookie } })).json() as TournamentList,
      read: async (id: string) =>
        await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData,
    };
  };
  const [otto, tina, uwe, vera] = [await signIn('Otto'), await signIn('Tina'), await signIn('Uwe'), await signIn('Vera')];
  const errorOf = async (response: Response) => [response.status, (await response.json() as { error: string }).error];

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
    const timer = setTimeout(() => reject(new Error('No tournaments:changed event arrived.')), 5_000);
    socket.once('tournaments:changed', () => {
      clearTimeout(timer);
      sql(`SELECT (SELECT count(*) FROM tournaments) || '/' || (SELECT count(*) FROM tournament_entries)`)
        .then(resolve, reject);
    });
  });

  const kart = {
    title: 'Mario Kart', format: 'knockout', maxParticipants: '2', startsAt: inHours(48),
    registrationClosesAt: inHours(24), location: 'Foyer', gameMode: 'Best of 3', rules: '**Regeln**',
  };
  const count = () => sql('SELECT count(*) FROM tournaments');

  // Without the right, from a foreign page or without a session nothing is stored.
  assert.equal((await tina.post('/tournaments/items', kart)).status, 403);
  assert.equal((await otto.post('/tournaments/items', kart, 'http://evil.example')).status, 403);
  assert.equal((await request('/tournaments/items', { method: 'POST', headers: { Origin: origin } })).status, 401);
  assert.equal((await request('/tournaments/list')).status, 401);

  // Invalid input says what is wrong.
  assert.deepEqual(await errorOf(await otto.post('/tournaments/items', { ...kart, registrationClosesAt: inHours(49) })),
    [422, 'Der Anmeldeschluss darf nicht nach dem Beginn liegen.']);
  assert.equal((await otto.post('/tournaments/items', { ...kart, maxParticipants: '65' })).status, 422);
  assert.equal((await otto.post('/tournaments/items', { ...kart, format: 'swiss' })).status, 422);
  assert.equal(await count(), '0');

  const announced = nextChange();
  const created = await otto.post('/tournaments/items', kart);
  assert.equal(created.status, 201);
  const { id } = await created.json() as { id: string };
  assert.equal(await announced, '1/0');

  // Everyone reads it; only the leader sees whom they could add.
  assert.equal((await tina.list()).canManage, false);
  assert.equal((await tina.list()).tournaments[0]!.title, 'Mario Kart');
  assert.deepEqual((await tina.read(id)).tournament.candidates, []);
  assert.equal((await otto.read(id)).tournament.candidates.length, 5);
  // A tournament of single players has no teams and invites into none.
  const solo = (await otto.read(id)).tournament;
  assert.deepEqual([solo.teams, solo.myInvitations], [[], []]);
  assert.equal((await request(`/tournaments/999/data`, { headers: { Cookie: tina.Cookie } })).status, 404);

  // Leading actions need the right.
  for (const intent of ['update', 'close', 'cancel', 'delete', 'admit', 'remove']) {
    assert.equal((await tina.act(id, intent, { ...kart, accountId: await accountId('Uwe'), entryId: '1' })).status, 403, intent);
  }

  // Signing up once; a second time changes nothing.
  const joined = nextChange();
  assert.equal((await tina.act(id, 'register')).status, 200);
  assert.equal(await joined, '1/1');
  assert.deepEqual(await errorOf(await tina.act(id, 'register')), [409, 'Dieses Konto ist schon angemeldet.']);
  assert.equal(await sql('SELECT count(*) FROM tournament_entries'), '1');
  assert.equal((await tina.list()).tournaments[0]!.joined, true);

  // Two requests at once for the last place: exactly one gets it.
  for (let round = 0; round < 5; round += 1) {
    const [first, second] = await Promise.all([uwe.act(id, 'register'), vera.act(id, 'register')]);
    const [winner, loser] = first.status === 200 ? [first, second] : [second, first];
    assert.equal(winner.status, 200);
    assert.deepEqual(await errorOf(loser), [409, 'Das Turnier ist voll.']);
    assert.equal(await sql('SELECT count(*) FROM tournament_entries'), '2');
    await (first.status === 200 ? uwe : vera).act(id, 'withdraw');
  }
  assert.equal((await uwe.act(id, 'register')).status, 200);

  // The leader cannot lower the maximum below those registered, nor add beyond it.
  // Two forms loaded from the same state: the second save is refused with the newer one and changes nothing.
  const loaded = await sql(`SELECT version FROM tournaments WHERE id = ${id}`);
  const ottoSaves = { ...kart, location: 'Bühne', version: loaded };
  assert.equal((await otto.act(id, 'update', ottoSaves)).status, 200);
  const stale = await otto.act(id, 'update', { ...kart, title: 'Kart-Cup', version: loaded });
  assert.equal(stale.status, 409);
  const conflict = await stale.json() as { reason: string; version: number; changedBy: string; current: Record<string, string> };
  assert.deepEqual(
    [conflict.reason, conflict.version, conflict.changedBy, conflict.current.location, conflict.current.title],
    ['version-conflict', Number(loaded) + 1, 'Otto', 'Bühne', 'Mario Kart'],
  );
  assert.equal(await sql(`SELECT title || '/' || location FROM tournaments WHERE id = ${id}`), 'Mario Kart/Bühne');
  // A repeated save, e.g. after a lost answer, is already stored.
  assert.equal((await otto.act(id, 'update', ottoSaves)).status, 200);
  assert.equal(await sql(`SELECT version FROM tournaments WHERE id = ${id}`), String(Number(loaded) + 1));
  assert.equal((await otto.act(id, 'update', { ...kart, version: '' })).status, 422);
  assert.equal((await otto.act(id, 'update', { ...kart, maxParticipants: '4' })).status, 200);
  assert.equal((await vera.act(id, 'register')).status, 200);
  assert.deepEqual(await errorOf(await otto.act(id, 'update', kart)),
    [422, 'Die Höchstzahl darf nicht unter der Zahl der Angemeldeten (3) liegen.']);
  assert.equal((await vera.act(id, 'withdraw')).status, 200);

  // After the deadline nobody signs up or off, but the leader still adds and removes.
  const beforeClosing = await sql(`SELECT version FROM tournaments WHERE id = ${id}`);
  assert.equal((await otto.act(id, 'close')).status, 200);
  // Closing changes the deadline of the form, so an older form does not open the registration again.
  assert.equal((await otto.act(id, 'update', { ...kart, maxParticipants: '4', version: beforeClosing })).status, 409);
  assert.deepEqual(await errorOf(await vera.act(id, 'register')), [409, 'Die Anmeldung ist geschlossen.']);
  assert.deepEqual(await errorOf(await tina.act(id, 'withdraw')), [409, 'Die Anmeldung ist geschlossen.']);
  assert.equal((await otto.act(id, 'close')).status, 409);
  assert.equal((await otto.act(id, 'admit', { accountId: await accountId('Vera') })).status, 200);
  assert.deepEqual(await errorOf(await otto.act(id, 'admit', { accountId: await accountId('Vera') })),
    [409, 'Dieses Konto ist schon angemeldet.']);
  const veraEntry = (await otto.read(id)).tournament.entries.find((entry) => entry.nickname === 'Vera')!;
  assert.equal((await otto.act(id, 'remove', { entryId: veraEntry.id })).status, 200);
  assert.equal((await otto.act(id, 'remove', { entryId: veraEntry.id })).status, 409);

  // A disabled account keeps its place and cannot be added; only leaders see the mark.
  await sql("UPDATE accounts SET status = 'disabled' WHERE nickname IN ('Uwe', 'Vera')");
  assert.equal((await otto.act(id, 'admit', { accountId: await accountId('Vera') })).status, 422);
  assert.deepEqual((await otto.read(id)).tournament.entries.map((entry) => [entry.nickname, entry.disabled]),
    [['Tina', false], ['Uwe', true]]);
  assert.ok((await tina.read(id)).tournament.entries.every((entry) => !entry.disabled));

  // A later deadline opens registration again.
  assert.equal((await otto.act(id, 'update', { ...kart, maxParticipants: '4' })).status, 200);
  assert.equal((await tina.act(id, 'withdraw')).status, 200);
  assert.equal((await tina.act(id, 'register')).status, 200);

  // The right is read on every request, and open views are told to load again.
  const Cookie = (await login('Admin', 'Admin-Test-123')).headers.getSetCookie()[0]!.split(';')[0]!;
  const group = await sql("SELECT id FROM groups WHERE name = 'Leitung'");
  const asAdmin = async (intent: 'grant' | 'revoke') => {
    const signalled = nextChange();
    const response = await request(`/admin/api/groups/${group}`, {
      method: 'POST', headers: { Cookie, Origin: origin },
      body: new URLSearchParams({ intent, action: 'tournaments.manage' }),
    });
    assert.equal(response.status, 200);
    await signalled;
  };
  await asAdmin('revoke');
  assert.equal((await otto.act(id, 'cancel')).status, 403);
  await asAdmin('grant');

  // Cancelling is final: no more sign-ups, but the tournament stays readable.
  assert.equal((await otto.act(id, 'cancel')).status, 200);
  assert.deepEqual(await errorOf(await tina.act(id, 'withdraw')), [409, 'Das Turnier wurde abgesagt.']);
  assert.equal((await otto.act(id, 'admit', { accountId: await accountId('Tina') })).status, 409);
  assert.equal((await otto.act(id, 'cancel')).status, 409);
  assert.equal((await tina.read(id)).tournament.entries.length, 2);

  // Deleting takes the entries along.
  const removed = nextChange();
  assert.equal((await otto.act(id, 'delete')).status, 200);
  assert.equal(await removed, '0/0');
  assert.equal((await otto.act(id, 'delete')).status, 404);
  assert.equal((await tina.act('abc', 'register')).status, 404);
  assert.equal((await tina.act('1', 'unknown')).status, 400);

  // The database itself refuses a deadline after the start.
  await assert.rejects(sql(`
    INSERT INTO tournaments (title, format, max_participants, starts_at, registration_closes_at, created_by)
    SELECT 'Falsch', 'knockout', 4, '2026-12-11 18:00+01', '2026-12-11 19:00+01', id FROM accounts WHERE nickname = 'Otto'
  `));
});
