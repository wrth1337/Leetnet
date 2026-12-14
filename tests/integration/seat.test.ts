import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SearchedPerson } from '../../src/domain/chat-targets';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Participants change only their own seat, admins that of any account.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Passwort-Test-1');
  await installation.sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash, status)
    VALUES ('Anna', 'Anna', 'Arndt', '${hash}', 'active'), ('Ben', 'Ben', 'Berg', '${hash}', 'active'),
      ('Dora', 'Dora', 'Dorn', '${hash}', 'disabled')`);
  const idOf = (nickname: string) => installation.sql(`SELECT id FROM accounts WHERE nickname = '${nickname}'`);
  const seatOf = (nickname: string) => installation.sql(`SELECT coalesce(seat, '-') FROM accounts WHERE nickname = '${nickname}'`);
  const [anna, ben, dora] = [await idOf('Anna'), await idOf('Ben'), await idOf('Dora')];
  const cookieFor = async (nickname: string, password = 'Passwort-Test-1') => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    return response.headers.get('set-cookie')!.split(';', 1)[0]!;
  };
  const cookie = await cookieFor('Anna');
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const post = (path: string, session: string | null, fields: Record<string, string>, withOrigin = true) =>
    request(path, {
      method: 'POST',
      headers: { ...(session ? { Cookie: session } : {}), ...(withOrigin ? { Origin: origin } : {}) },
      body: new URLSearchParams(fields),
    });
  const manage = (session: string | null, id: string, seat: string) =>
    post(`/admin/api/participants/${id}`, session, { intent: 'seat', seat });

  // The own seat: trimmed, and only the own one, whatever else the form names.
  const own = await post('/account/seat', cookie, { seat: '  B12 ', accountId: ben, id: ben });
  assert.equal(own.status, 200);
  assert.deepEqual(await own.json(), { seat: 'B12' });
  assert.equal(await seatOf('Anna'), 'B12');
  assert.equal(await seatOf('Ben'), '-');
  assert.match(await (await request('/account', { headers: { Cookie: cookie } })).text(), /value="B12"/);

  // Anonymous callers and foreign origins change nothing.
  assert.equal((await post('/account/seat', null, { seat: 'X1' })).status, 401);
  assert.equal((await post('/account/seat', cookie, { seat: 'X1' }, false)).status, 403);
  assert.equal((await manage(null, anna, 'X1')).status, 401);

  // A participant cannot use the admin entry for somebody else.
  assert.equal((await manage(cookie, ben, 'X1')).status, 403);
  assert.equal(await seatOf('Ben'), '-');
  assert.equal(await seatOf('Anna'), 'B12');

  // Too long is refused and keeps the old seat; 20 characters fit.
  assert.equal((await post('/account/seat', cookie, { seat: 'x'.repeat(21) })).status, 422);
  assert.equal((await post('/account/seat', cookie, {})).status, 422);
  assert.equal(await seatOf('Anna'), 'B12');
  assert.equal((await manage(admin, anna, 'x'.repeat(21))).status, 422);
  assert.equal((await manage(admin, anna, 'x'.repeat(20))).status, 200);
  assert.equal(await seatOf('Anna'), 'x'.repeat(20));

  // An admin sets any seat, also a taken one and that of a disabled account.
  assert.equal((await manage(admin, anna, 'B12')).status, 200);
  assert.equal((await manage(admin, ben, 'b12')).status, 200);
  assert.equal((await manage(admin, dora, 'C3')).status, 200);
  assert.deepEqual([await seatOf('Anna'), await seatOf('Ben'), await seatOf('Dora')], ['B12', 'b12', 'C3']);
  assert.equal((await manage(admin, '999999', 'C4')).status, 404);

  // The person search of the chat names the seat.
  const search = await request('/chat/people', { headers: { Cookie: cookie } });
  const { people } = await search.json() as { people: SearchedPerson[] };
  assert.deepEqual(people.map((person) => [person.nickname, person.seat]), [['Admin', null], ['Ben', 'b12']]);

  // An empty entry removes the seat.
  assert.deepEqual(await (await post('/account/seat', cookie, { seat: '   ' })).json(), { seat: null });
  assert.equal(await installation.sql(`SELECT seat IS NULL FROM accounts WHERE id = ${anna}`), 't');
});
