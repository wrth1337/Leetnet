import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { currentVersion } from '../fixtures/tournament-version';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Rangliste-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Leaderboard attempts are reported, decided and limited; only the direction closes it.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Bert', 'Cleo'];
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

  const signIn = async (nickname: string) => {
    const Cookie = (await login(nickname, password)).headers.getSetCookie()[0]!.split(';')[0]!;
    const accountId = await sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
    const post = (path: string, fields: Record<string, string>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
    };
    return {
      accountId,
      post,
      act: async (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...await currentVersion(sql, id, intent), ...fields }),
      read: async (id: string) =>
        (await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData).tournament,
    };
  };
  const otto = await signIn('Otto');
  const anna = await signIn('Anna');
  const bert = await signIn('Bert');
  const cleo = await signIn('Cleo');
  const ok = async (response: Response) => assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const reasonOf = async (response: Response) =>
    [response.status, (await response.json() as { reason: string }).reason];

  const fields = {
    title: 'Riesen-Jenga', format: 'leaderboard', scoring: 'points', attemptLimit: '2', maxParticipants: '',
    startsAt: inHours(24), location: '', gameMode: '', rules: '',
  };
  const create = async (change: Record<string, string> = {}) => {
    const response = await otto.post('/tournaments/items', { ...fields, ...change });
    assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
    return (await response.json() as { id: string }).id;
  };
  assert.equal((await anna.post('/tournaments/items', fields)).status, 403);
  const id = await create();

  // Before the start one signs up, but reports nothing. There is no draw and no deadline to close.
  await ok(await anna.act(id, 'register'));
  await ok(await bert.act(id, 'register'));
  assert.deepEqual(await reasonOf(await anna.act(id, 'attempt', { value: '10' })), [409, 'not-running']);
  assert.deepEqual(await reasonOf(await otto.act(id, 'close')), [409, 'wrong-kind']);
  assert.deepEqual(await reasonOf(await otto.act(id, 'draw')), [409, 'wrong-kind']);

  // From the start on it runs and still takes participants.
  await ok(await otto.act(id, 'update', { ...fields, startsAt: inHours(-1) }));
  await ok(await cleo.act(id, 'register'));
  await ok(await cleo.act(id, 'withdraw'));
  assert.deepEqual(await reasonOf(await cleo.act(id, 'attempt', { value: '10' })), [409, 'not-registered']);
  assert.deepEqual(await reasonOf(await anna.act(id, 'attempt', { value: 'viel' })), [422, 'attempt-value']);
  await ok(await anna.act(id, 'attempt', { value: '10' }));
  let tournament = await otto.read(id);
  const [first] = tournament.attempts;
  assert.equal(first!.status, 'open');
  assert.ok(tournament.startedAt);

  // After the first attempt: no way out for the player, no start in the future, no other scoring, no deleting.
  assert.deepEqual(await reasonOf(await anna.act(id, 'withdraw')), [409, 'has-attempts']);
  assert.deepEqual(await reasonOf(await otto.act(id, 'update', { ...fields, startsAt: inHours(2) })), [422, 'start']);
  assert.deepEqual(
    await reasonOf(await otto.act(id, 'update', { ...fields, startsAt: inHours(-1), scoring: 'time' })),
    [409, 'settings-locked'],
  );
  assert.deepEqual(await reasonOf(await otto.act(id, 'delete')), [409, 'started']);
  assert.deepEqual(await reasonOf(await otto.act(id, 'drop-out', { entryId: first!.entryId })), [409, 'wrong-kind']);

  // Only leaders decide, enter, close and reopen.
  for (const [intent, extra] of [
    ['accept-attempt', { attemptId: first!.id }], ['reject-attempt', { attemptId: first!.id }],
    ['enter-attempt', { entryId: first!.entryId, value: '99' }], ['close-leaderboard', {}], ['reopen-leaderboard', {}],
  ] as [string, Record<string, string>][]) {
    assert.deepEqual(await reasonOf(await anna.act(id, intent, extra)), [403, 'forbidden'], intent);
  }

  // Two requests for the last attempt: exactly one gets it.
  const both = await Promise.all([anna.act(id, 'attempt', { value: '20' }), anna.act(id, 'attempt', { value: '30' })]);
  assert.deepEqual(both.map((response) => response.status).sort(), [200, 409]);
  assert.equal((await otto.read(id)).attempts.length, 2);

  // A rejected attempt does not count, so one is free again; closing waits for the open ones.
  assert.deepEqual(await reasonOf(await otto.act(id, 'close-leaderboard')), [409, 'attempts-open']);
  await ok(await otto.act(id, 'accept-attempt', { attemptId: first!.id }));
  assert.deepEqual(await reasonOf(await otto.act(id, 'accept-attempt', { attemptId: first!.id })), [409, 'attempt-decided']);
  const second = (await otto.read(id)).attempts.find((attempt) => attempt.status === 'open')!;
  await ok(await otto.act(id, 'reject-attempt', { attemptId: second.id }));
  await ok(await otto.act(id, 'enter-attempt', { entryId: first!.entryId, value: '15' }));
  assert.deepEqual(
    await reasonOf(await otto.act(id, 'enter-attempt', { entryId: first!.entryId, value: '16' })), [409, 'attempt-limit'],
  );

  await ok(await otto.act(id, 'close-leaderboard'));
  tournament = await otto.read(id);
  assert.equal(tournament.finished, true);
  assert.deepEqual(await reasonOf(await bert.act(id, 'attempt', { value: '5' })), [409, 'finished']);
  assert.deepEqual(await reasonOf(await cleo.act(id, 'register')), [409, 'closed']);
  await ok(await otto.act(id, 'reopen-leaderboard'));
  await ok(await bert.act(id, 'attempt', { value: '5' }));
  // The leader removes a participant together with their attempts.
  await ok(await otto.act(id, 'remove', { entryId: first!.entryId }));
  assert.deepEqual((await otto.read(id)).attempts.map((attempt) => attempt.value), [5]);

  // A team takes its place while the leaderboard runs, and keeps it once it has an attempt.
  const teams = await create({ entryKind: 'team', teamSize: '2', substitutes: '0', startsAt: inHours(-1), scoring: 'time' });
  await ok(await anna.act(teams, 'found-team', { name: 'Turmbau', open: 'true' }));
  const teamId = (await anna.read(teams)).teams[0]!.id;
  await ok(await bert.act(teams, 'join-team', { teamId }));
  assert.deepEqual(await reasonOf(await bert.act(teams, 'attempt', { value: '1:05,30' })), [403, 'not-captain']);
  await ok(await anna.act(teams, 'attempt', { value: '1:05,30' }));
  assert.equal((await anna.read(teams)).attempts[0]!.value, 6530);
  assert.deepEqual(await reasonOf(await bert.act(teams, 'leave-team', { teamId })), [409, 'has-attempts']);
  assert.deepEqual(await reasonOf(await anna.act(teams, 'dissolve-team', { teamId })), [409, 'has-attempts']);
  await ok(await otto.act(teams, 'remove-member', { teamId, accountId: bert.accountId }));
  assert.equal((await otto.read(teams)).attempts.length, 1);
});
