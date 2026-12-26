import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import type { TournamentData } from '../../src/domain/tournaments';
import { hashPassword } from '../../src/server/accounts/password';
import { currentVersion } from '../fixtures/tournament-version';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Turnier-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('The tournament direction draws, starts and enters results; the winner advances.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  const nicknames = ['Otto', 'Anna', 'Ben', 'Cleo', 'Dora', 'Emil'];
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
    const post = (path: string, fields: Record<string, string>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
    };
    return {
      Cookie,
      post,
      act: async (id: string, intent: string, fields: Record<string, string> = {}) =>
        post(`/tournaments/${id}/actions`, { intent, ...await currentVersion(sql, id, intent), ...fields }),
      read: async (id: string) =>
        (await (await request(`/tournaments/${id}/data`, { headers: { Cookie } })).json() as TournamentData).tournament,
    };
  };
  const otto = await signIn('Otto');
  const anna = await signIn('Anna');
  const errorOf = async (response: Response) => [response.status, (await response.json() as { error: string }).error];
  const accountId = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);

  const cup = {
    title: 'Cup', format: 'knockout', maxParticipants: '8', startsAt: inHours(48), registrationClosesAt: inHours(24),
    location: '', gameMode: '', rules: '', thirdPlace: 'on',
  };
  const { id } = await (await otto.post('/tournaments/items', cup)).json() as { id: string };
  const admit = async (nickname: string) =>
    otto.act(id, 'admit', { accountId: await accountId(nickname) });
  assert.equal((await admit('Anna')).status, 200);
  const shown = async () => (await otto.read(id)).seeding?.join(',') ?? '';
  const matches = () => sql(`SELECT count(*) FROM tournament_matches WHERE tournament_id = ${id}`);

  // Drawing waits for the deadline.
  assert.deepEqual(await errorOf(await otto.act(id, 'draw')), [409, 'Die Anmeldung ist noch offen.']);
  assert.equal((await otto.act(id, 'close')).status, 200);
  assert.deepEqual(await errorOf(await otto.act(id, 'draw')),
    [409, 'Für ein K.-o.-Turnier braucht es mindestens 2 Teilnehmer.']);
  for (const nickname of ['Ben', 'Cleo', 'Dora']) assert.equal((await admit(nickname)).status, 200);
  assert.deepEqual(await errorOf(await otto.act(id, 'start', { seeding: '' })),
    [409, 'Die Teilnehmer haben sich geändert. Lose neu aus.']);

  // Only leaders draw, move, start, set times and enter results.
  for (const intent of ['draw', 'move-seed', 'start', 'round-times', 'result']) {
    assert.equal((await anna.act(id, intent, { seeding: '', matchId: '1' })).status, 403, intent);
  }

  assert.equal((await otto.act(id, 'draw')).status, 200);
  const drawn = await shown();
  assert.equal(drawn.split(',').length, 4);
  assert.equal((await anna.read(id)).seeding, null, 'only leaders see the preview');

  // Moving and starting hold only for the seeding that was shown.
  const [first, second] = drawn.split(',');
  assert.equal((await otto.act(id, 'move-seed', { entryId: second!, direction: 'up', seeding: drawn })).status, 200);
  assert.deepEqual((await shown()).split(',').slice(0, 2), [second, first]);
  const outdated = [409, 'Die Setzliste wurde inzwischen geändert. Hier ist der neue Stand.'];
  assert.deepEqual(await errorOf(await otto.act(id, 'move-seed', { entryId: second!, direction: 'down', seeding: drawn })), outdated);
  assert.deepEqual(await errorOf(await otto.act(id, 'start', { seeding: drawn })), outdated);

  // A change of the participants after the draw, even the loss of the last seed, needs a new draw.
  const last = (await shown()).split(',').at(-1)!;
  assert.equal((await otto.act(id, 'remove', { entryId: last })).status, 200);
  assert.equal((await otto.read(id)).seeding, null);
  assert.equal((await otto.read(id)).seedingOutdated, true);
  assert.equal((await otto.act(id, 'draw')).status, 200);
  assert.equal((await admit('Emil')).status, 200);
  assert.equal((await otto.read(id)).seeding, null);
  assert.equal(await matches(), '0');

  // Round times: before the start, in order.
  assert.deepEqual(await errorOf(await otto.act(id, 'round-times', { semifinal: inHours(60), final: inHours(59) })),
    [422, 'Finale: Eine Runde beginnt nicht vor der vorherigen und nicht vor dem Turnier.']);
  const times = { semifinal: inHours(50), final: inHours(52) };
  assert.equal((await otto.act(id, 'round-times', times)).status, 200);
  // A dialog opened before that save overwrites nothing, unless it sends what is stored.
  const stale = await otto.act(id, 'round-times', { semifinal: inHours(49), version: '1' });
  assert.equal(stale.status, 409);
  const conflict = await stale.json() as { version: number; changedBy: string; current: Record<string, string> };
  assert.deepEqual([conflict.version, conflict.changedBy, conflict.current], [2, 'Otto', times]);
  assert.equal(await sql(`SELECT count(*) FROM tournament_round_times WHERE tournament_id = ${id}`), '2');
  assert.equal((await otto.act(id, 'round-times', { ...times, version: '1' })).status, 200);
  assert.equal(await sql(`SELECT round_times_version FROM tournaments WHERE id = ${id}`), '2');
  assert.equal((await otto.act(id, 'round-times', { ...times, version: '' })).status, 422);

  assert.equal((await otto.act(id, 'draw')).status, 200);
  const seeding = await shown();

  const socket = io(origin, {
    transports: ['websocket'], extraHeaders: { Cookie: anna.Cookie, Origin: origin }, reconnection: false, forceNew: true,
  });
  t.after(() => socket.disconnect());
  await new Promise<Socket>((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
  const announced = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No tournaments:changed event arrived.')), 5_000);
    socket.once('tournaments:changed', () => {
      clearTimeout(timer);
      matches().then(resolve, reject);
    });
  });

  // Two starts at once create the matches exactly once.
  const starts = await Promise.all([otto.act(id, 'start', { seeding }), otto.act(id, 'start', { seeding })]);
  assert.deepEqual(starts.map((response) => response.status).sort(), [200, 409]);
  assert.equal(await announced, '4', 'the event follows the commit');
  assert.equal(await matches(), '4');
  assert.deepEqual(await errorOf(await otto.act(id, 'start', { seeding })), [409, 'Das Turnier hat schon begonnen.']);
  // With four entries the semi-finals are the first round, so their time is dropped.
  assert.equal(await sql(`SELECT string_agg(round_key, ',') FROM tournament_round_times WHERE tournament_id = ${id}`), 'final');

  // The start moves only as far as the announced rounds allow.
  const startsAt = () => sql(`SELECT starts_at FROM tournaments WHERE id = ${id}`);
  const announcedStart = await startsAt();
  assert.deepEqual(await errorOf(await otto.act(id, 'update', { ...cup, startsAt: inHours(53) })),
    [422, 'Finale: Die Startzeit läge vor dem neuen Beginn. Ändere zuerst die Rundenzeiten.']);
  assert.equal(await startsAt(), announcedStart);
  assert.equal((await otto.act(id, 'update', { ...cup, startsAt: inHours(51) })).status, 200);

  // The places are fixed now.
  for (const [intent, fields] of [
    ['admit', { accountId: await accountId('Dora') }], ['remove', { entryId: first! }], ['delete', {}], ['draw', {}],
  ] as const) {
    assert.equal((await otto.act(id, intent, fields)).status, 409, intent);
  }
  // Emil joined last, so he certainly takes part.
  const emil = await signIn('Emil');
  assert.deepEqual(await errorOf(await emil.act(id, 'withdraw')), [409, 'Die Anmeldung ist geschlossen.']);
  assert.deepEqual(await errorOf(await otto.act(id, 'update', { ...cup, thirdPlace: '' })),
    [409, 'Turniersystem, Höchstzahl, Gruppen und Spiel um Platz 3 stehen ab dem Start fest.']);

  let running = await otto.read(id);
  const order = seeding.split(',');
  const find = (round: number, position: number, thirdPlace = false) => running.matches.find(
    (match) => match.round === round && match.position === position && match.thirdPlace === thirdPlace)!;
  const [semi1, semi2] = [find(1, 0), find(1, 1)];
  assert.deepEqual([semi1.homeEntryId, semi1.awayEntryId], [order[0], order[3]]);
  const result = (matchId: string, homeScore: string, awayScore: string) =>
    otto.act(id, 'result', { matchId, homeScore, awayScore });

  assert.deepEqual(await errorOf(await result(semi1.id, '1', '1')), [422, 'Ein Unentschieden ist im K.-o. nicht möglich.']);
  assert.equal((await result(semi1.id, '1000', '1')).status, 422);
  assert.deepEqual(await errorOf(await result(find(2, 0).id, '2', '0')),
    [409, 'Die Gegner dieses Spiels stehen noch nicht fest.']);
  assert.equal(await sql('SELECT count(*) FROM tournament_matches WHERE decided_at IS NOT NULL'), '0');

  assert.equal((await result(semi1.id, '2', '0')).status, 200);
  assert.deepEqual(await errorOf(await result(semi1.id, '0', '2')), [409, 'Dieses Spiel hat schon ein Ergebnis.']);
  assert.equal((await result(semi2.id, '1', '3')).status, 200);
  running = await otto.read(id);
  assert.deepEqual([find(2, 0).homeEntryId, find(2, 0).awayEntryId], [order[0], semi2.awayEntryId]);
  assert.deepEqual([find(2, 0, true).homeEntryId, find(2, 0, true).awayEntryId], [order[3], semi2.homeEntryId]);
  assert.equal(find(1, 0).decidedBy?.nickname, 'Otto');
  assert.equal(running.finished, false);

  // Cancelled while running, it still counts as started: it keeps its settings, its seeds and its results.
  await sql(`UPDATE tournaments SET cancelled_at = now() WHERE id = ${id}`);
  assert.deepEqual(await errorOf(await otto.act(id, 'delete')), [409, 'Das Turnier hat schon begonnen.']);
  assert.equal((await otto.act(id, 'update', { ...cup, maxParticipants: '16' })).status, 409);
  assert.equal((await otto.act(id, 'update', cup)).status, 200);
  assert.equal(await sql(`SELECT count(*) FROM tournament_entries WHERE tournament_id = ${id} AND seed IS NOT NULL`), '4');
  assert.equal(await matches(), '4');
  await sql(`UPDATE tournaments SET cancelled_at = NULL WHERE id = ${id}`);

  assert.equal((await result(find(2, 0, true).id, '5', '4')).status, 200);
  assert.equal((await result(find(2, 0).id, '3', '2')).status, 200);
  assert.equal((await otto.read(id)).finished, true);
  assert.deepEqual(await errorOf(await otto.act(id, 'cancel')), [409, 'Das Turnier ist beendet.']);
});
