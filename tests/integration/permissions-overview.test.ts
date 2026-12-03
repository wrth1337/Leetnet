import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

// The rows of the room grant table as rendered: group name, then one entry per room.
function roomGrantRows(html: string) {
  const table = html.match(/<caption[^>]*>Raumfreigaben je Gruppe<\/caption>[\s\S]*?<\/table>/)?.[0];
  assert.ok(table, 'the room grant table is missing');
  const body = table.slice(table.indexOf('<tbody'));
  const text = (part: string) => part.replace(/<!--.*?-->/g, '').replace(/<[^>]*>/g, '');
  return Object.fromEntries([...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => {
    const name = text(row!.match(/<th[^>]*>([\s\S]*?)<\/th>/)![1]!);
    const cell = row!.match(/<td[^>]*>([\s\S]*?)<\/td>/)![1]!;
    const entries = [...cell.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(([, entry]) => text(entry!));
    return [name, entries.length > 0 ? entries : text(cell)];
  }));
}

test('Die Rechteübersicht liefert Admins je Gruppe die Raumfreigaben; Teilnehmer bekommen sie nicht.', async (t) => {
  const { installation: { sql }, request, login, origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const hash = await hashPassword('Teilnehmer-Test-123');
  await sql(`INSERT INTO accounts (nickname, first_name, last_name, password_hash) VALUES ('Tina', 'Tina', 'Teilnehmer', '${hash}');
    INSERT INTO group_memberships (account_id, group_id)
      SELECT a.id, i.participant_group_id FROM accounts a CROSS JOIN installation i WHERE a.nickname = 'Tina';
    INSERT INTO groups (name) VALUES ('Küche'), ('Orga');
    INSERT INTO chat_rooms (name) VALUES ('Orga intern'), ('Orga-Infos')`);
  const idOf = (table: 'groups' | 'chat_rooms', name: string) => sql(`SELECT id FROM ${table} WHERE name = '${name}'`);

  const cookieFor = async (nickname: string, password: string) =>
    (await login(nickname, password)).headers.getSetCookie()[0]!.split(';', 1)[0]!;
  const admin = await cookieFor('Admin', 'Admin-Test-123');
  const grant = async (room: string, group: string, access: string) => {
    const response = await request(`/admin/api/rooms/${await idOf('chat_rooms', room)}`, {
      method: 'POST',
      headers: { Cookie: admin, Origin: origin },
      body: new URLSearchParams({ intent: 'grant', groupId: await idOf('groups', group), access }),
    });
    assert.equal(response.status, 200);
  };
  const overview = async () => {
    const response = await request('/admin/permissions', { headers: { Cookie: admin } });
    assert.equal(response.status, 200);
    return roomGrantRows(await response.text());
  };

  const withoutGrants = {
    Admin: 'Alle Rechte', Küche: 'Keine Freigaben', Orga: 'Keine Freigaben', Teilnehmer: 'Keine Freigaben',
  };
  assert.deepEqual(await overview(), withoutGrants);

  await grant('Orga-Infos', 'Teilnehmer', 'read');
  await grant('Orga-Infos', 'Orga', 'write');
  await grant('Orga intern', 'Orga', 'write');
  // Each group lists only its own rooms, by name; "Allgemein" needs no grant and is not listed.
  assert.deepEqual(await overview(), {
    ...withoutGrants,
    Orga: ['Orga intern: Schreiben', 'Orga-Infos: Schreiben'],
    Teilnehmer: ['Orga-Infos: Lesen'],
  });

  await grant('Orga intern', 'Orga', 'read');
  await grant('Orga-Infos', 'Orga', 'none');
  await grant('Orga-Infos', 'Teilnehmer', 'none');
  assert.deepEqual(await overview(), { ...withoutGrants, Orga: ['Orga intern: Lesen'] });

  const participant = await request('/admin/permissions', {
    headers: { Cookie: await cookieFor('Tina', 'Teilnehmer-Test-123') },
  });
  assert.equal(participant.status, 403);
  assert.doesNotMatch(await participant.text(), /Raumfreigaben|Orga intern/);
});
