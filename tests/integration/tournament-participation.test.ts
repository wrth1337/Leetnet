import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBerlinLocalInput } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Teilnahme-1';
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));

test('Profile and home page load the tournaments of several accounts in one go without mixing their data.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES
      ('Anna', 'Anna', 'Test', '${hash}'), ('Benni', 'Benni', 'Test', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname <> 'Admin';
  `);
  const signIn = async (nickname: string, secret: string) => {
    const Cookie = (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
    const post = (path: string, fields: Record<string, string>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
    };
    return { post, get: (path: string) => request(path, { headers: { Cookie } }) };
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  const anna = await signIn('Anna', password);
  const benni = await signIn('Benni', password);

  const create = async (fields: Record<string, string>) => {
    const response = await admin.post('/tournaments/items', {
      maxParticipants: '8', startsAt: inHours(24), location: '', gameMode: '', rules: '', ...fields,
    });
    assert.equal(response.status, 201, JSON.stringify(await response.clone().json()));
    return (await response.json() as { id: string }).id;
  };
  const kickerA = await create({ title: 'Kicker Alpha', format: 'knockout' });
  const kickerB = await create({ title: 'Kicker Beta', format: 'knockout' });
  const jenga = await create({ title: 'Jenga Gamma', format: 'leaderboard', scoring: 'points', attemptLimit: '2', maxParticipants: '' });
  for (const id of [kickerA, kickerB, jenga]) assert.equal((await anna.post(`/tournaments/${id}/actions`, { intent: 'register' })).status, 200);
  assert.equal((await benni.post(`/tournaments/${kickerA}/actions`, { intent: 'register' })).status, 200);

  const idOf = (nickname: string) => sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const tournamentsOf = async (viewer: typeof anna, nickname: string) => {
    const html = await (await viewer.get(`/people/${await idOf(nickname)}`)).text();
    return /id="profile-tournaments"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  };
  const annas = await tournamentsOf(anna, 'Anna');
  for (const title of ['Kicker Alpha', 'Kicker Beta', 'Jenga Gamma']) assert.ok(annas.includes(title), `Anna's profile does not mention "${title}".`);
  const bennis = await tournamentsOf(anna, 'Benni');
  assert.ok(bennis.includes('Kicker Alpha'));
  assert.ok(!bennis.includes('Kicker Beta') && !bennis.includes('Jenga Gamma'));

  // "Your games" on the home page lists the ongoing tournaments of the viewer only; the programme names all.
  const home = await (await benni.get('/')).text();
  const games = /aria-labelledby="home-games"[\s\S]*?<\/section>/.exec(home)?.[0] ?? '';
  assert.ok(games.includes(`href="/tournaments/${kickerA}"`), "Benni's matches do not mention Kicker Alpha.");
  assert.ok(!games.includes(`href="/tournaments/${kickerB}"`), "Benni's matches mention a foreign tournament.");
});
