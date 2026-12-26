import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toBerlinLocalInput, type Schedule } from '../../src/domain/schedule';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Passwort-Programm-1';

// A wall clock time in Berlin, so many hours from now.
const inHours = (hours: number) => toBerlinLocalInput(new Date(Date.now() + hours * 3_600_000));
const shown = (iso: string) => toBerlinLocalInput(new Date(iso));

test('Tournaments appear in the programme, follow a moved round and are gone after cancellation.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword(password);
  await sql(`
    INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Anna', 'Anna', 'Test', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a, installation i WHERE a.nickname = 'Anna';
  `);
  const signIn = async (nickname: string, secret: string) => {
    const Cookie = (await login(nickname, secret)).headers.getSetCookie()[0]!.split(';')[0]!;
    const post = (path: string, fields: Record<string, string>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return request(path, { method: 'POST', headers: { Cookie, Origin: origin }, body });
    };
    const get = (path: string) => request(path, { headers: { Cookie } });
    return { post, get, schedule: async () => await (await get('/schedule/list')).json() as Schedule };
  };
  const admin = await signIn('Admin', 'Admin-Test-123');
  const anna = await signIn('Anna', password);
  const programme = async () => (await anna.schedule()).items.map((item) => [item.title, shown(item.startsAt)]);

  const start = inHours(24);
  const semifinal = inHours(26);
  const created = await admin.post('/tournaments/items', {
    title: 'Kicker', format: 'knockout', maxParticipants: '8', startsAt: start, location: 'Foyer',
  });
  const { id } = await created.json() as { id: string };
  assert.equal((await admin.post(`/tournaments/${id}/actions`, { intent: 'round-times', version: '1', semifinal })).status, 200);
  assert.deepEqual(await programme(), [['Kicker', start], ['Kicker · Halbfinale', semifinal]]);

  const moved = inHours(28);
  assert.equal((await admin.post(`/tournaments/${id}/actions`, { intent: 'round-times', version: '2', semifinal: moved })).status, 200);
  assert.deepEqual(await programme(), [['Kicker', start], ['Kicker · Halbfinale', moved]]);
  // Nothing of it is stored as an item of the programme.
  assert.equal(await sql('SELECT count(*) FROM schedule_items'), '0');

  // The programme of the home page and the own game open the tournament; the profile lists it.
  assert.equal((await anna.post(`/tournaments/${id}/actions`, { intent: 'register' })).status, 200);
  const home = await (await anna.get('/')).text();
  assert.match(home, /id="home-games"/);
  assert.match(home, new RegExp(`href="/tournaments/${id}"`));
  const annaId = await sql(`SELECT id FROM accounts WHERE nickname = 'Anna'`);
  assert.match(await (await anna.get(`/people/${annaId}`)).text(), /id="profile-tournaments"[\s\S]*Kicker/);
  // Whoever does not take part has neither section.
  const adminId = await sql(`SELECT id FROM accounts WHERE nickname = 'Admin'`);
  assert.doesNotMatch(await (await admin.get('/')).text(), /id="home-games"/);
  assert.doesNotMatch(await (await anna.get(`/people/${adminId}`)).text(), /id="profile-tournaments"/);

  assert.equal((await admin.post(`/tournaments/${id}/actions`, { intent: 'cancel' })).status, 200);
  assert.deepEqual(await programme(), []);
  assert.doesNotMatch(await (await anna.get('/')).text(), /id="home-games"/);
  assert.match(await (await anna.get(`/people/${annaId}`)).text(), /Abgesagt/);
});
