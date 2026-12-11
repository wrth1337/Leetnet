import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startInstalledWebApp } from '../fixtures/web-app';

test('Der Systemraum erscheint in der Sprache des Betrachters; „Allgemein“ und „General“ sind für andere Räume gesperrt.', async (t) => {
  const { installation, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const cookie = (await login('Admin', 'Admin-Test-123')).headers.get('set-cookie')!.split(';', 1)[0]!;
  const send = (path: string, fields: Record<string, string>, language: 'de' | 'en' = 'de') => request(path, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: origin, 'Accept-Language': language },
    body: new URLSearchParams(fields),
  });
  const roomNames = async (language: 'de' | 'en') => {
    const response = await request('/chat/list', { headers: { Cookie: cookie, 'Accept-Language': language } });
    return ((await response.json()) as { chats: { kind: string; name: string }[] }).chats.filter((chat) => chat.kind === 'room').map((chat) => chat.name);
  };

  // The stored name stays German; the list shows the name of the viewer's language.
  assert.deepEqual(await roomNames('de'), ['Allgemein']);
  assert.deepEqual(await roomNames('en'), ['General']);
  assert.equal(await installation.sql('SELECT name FROM chat_rooms WHERE is_system'), 'Allgemein');
  const rooms = async (language: 'de' | 'en') =>
    (await request('/admin/chat-rooms', { headers: { Cookie: cookie, 'Accept-Language': language } })).text();
  assert.match(await rooms('en'), />General</);
  assert.doesNotMatch(await rooms('en'), />Allgemein</);

  // The names of both languages are taken for other rooms, whatever the case.
  for (const name of ['Allgemein', 'allgemein', 'General', 'GENERAL']) {
    const created = await send('/admin/api/rooms', { name }, 'en');
    assert.equal(created.status, 409, `create ${name}`);
    assert.equal((await created.json() as { error: string }).error, 'This name is reserved for the system room.');
  }
  const german = await send('/admin/api/rooms', { name: 'General' });
  assert.equal((await german.json() as { error: string }).error, 'Dieser Name ist dem Systemraum vorbehalten.');
  const created = await send('/admin/api/rooms', { name: 'Orga' });
  assert.equal(created.status, 201);
  const { id } = await created.json() as { id: string };
  assert.equal((await send(`/admin/api/rooms/${id}`, { intent: 'rename', name: 'General' })).status, 409);
  assert.equal(await installation.sql(`SELECT name FROM chat_rooms WHERE id = ${id}`), 'Orga');
  assert.equal(await installation.sql("SELECT count(*) FROM chat_rooms WHERE lower(name) IN ('general', 'allgemein')"), '1');
  // The new room keeps the name it was given.
  assert.deepEqual((await roomNames('en')).sort(), ['General', 'Orga']);
});
