import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword } from '../../src/server/accounts/password';
import { startInstalledWebApp } from '../fixtures/web-app';

test('The admin dashboard checks the signed-in account on direct HTTP requests', async (t) => {
  const adminPassword = 'Admin-Test-123';
  const participantPassword = 'Participant-Test-123';
  const { installation, request, login } = await startInstalledWebApp(t, adminPassword);
  const participantHash = await hashPassword(participantPassword);
  await installation.sql(`
    INSERT INTO groups (name) VALUES ('Redaktion');
    INSERT INTO group_grants (group_id, action_key)
    SELECT id, 'pages.publish' FROM groups WHERE name = 'Redaktion';
    INSERT INTO accounts (nickname, first_name, last_name, password_hash)
    VALUES ('Martina', 'Martina', 'Beispiel', '${participantHash}');
    INSERT INTO group_memberships (account_id, group_id)
    SELECT a.id, g.id FROM accounts a CROSS JOIN groups g
    WHERE a.nickname = 'Martina' AND g.name IN ('Teilnehmer', 'Redaktion');
  `);

  const sessionHeaders = async (nickname: string, password: string) => {
    const response = await login(nickname, password);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/account');
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    return { Cookie: cookie.split(';', 1)[0]! };
  };

  const views = [
    { path: '/admin/settings', label: 'Einstellungen' },
    { path: '/admin/participants', label: 'Teilnehmer' },
    { path: '/admin/permissions', label: 'Rechte' },
    { path: '/admin/files', label: 'Dateiablage' },
    { path: '/admin/pages', label: 'Seiten' },
    { path: '/admin/announcements', label: 'Ankündigungen' },
  ];

  const anonymous = await request('/admin');
  assert.equal(anonymous.status, 307);
  assert.equal(anonymous.headers.get('location'), '/?login=required&next=%2Fadmin#login');
  for (const view of views) {
    const response = await request(view.path);
    assert.equal(response.status, 307, view.path);
    assert.equal(response.headers.get('location'), `/?login=required&next=${encodeURIComponent(view.path)}#login`, view.path);
  }

  const participantHeaders = await sessionHeaders('Martina', participantPassword);
  const forbidden = await request('/admin', { headers: participantHeaders });
  assert.equal(forbidden.status, 403);
  const participantAccount = await request('/account', { headers: participantHeaders });
  assert.equal(participantAccount.status, 200);
  const participantHtml = await participantAccount.text();
  assert.match(participantHtml, /<title>Mein Konto – LANtern<\/title>/);
  // Neither the account page nor the sidebar leads a participant into the admin area.
  assert.doesNotMatch(participantHtml, /href="\/admin[/"]|Seiten veröffentlichen/);

  for (const view of views) {
    const response = await request(view.path, { headers: participantHeaders });
    assert.equal(response.status, 403, view.path);
  }
  // The editors outside the dashboard refuse in the same way; Martina may publish pages, but no announcements.
  assert.equal((await request('/announcements/new', { headers: participantHeaders })).status, 403);
  // Unknown addresses and unknown content answer 404.
  for (const path of ['/gibt-es-nicht', '/pages/999999', '/announcements/999999']) {
    assert.equal((await request(path, { headers: participantHeaders })).status, 404, path);
  }

  const adminHeaders = await sessionHeaders('Admin', adminPassword);
  const adminAccount = await request('/account', { headers: adminHeaders });
  assert.match(await adminAccount.text(), /href="\/admin"/);
  const index = await request('/admin', { headers: adminHeaders });
  assert.equal(index.status, 307);
  assert.equal(index.headers.get('location'), '/admin/settings');
  for (const view of views) {
    const response = await request(view.path, { headers: adminHeaders });
    assert.equal(response.status, 200, view.path);
    const html = await response.text();
    assert.match(html, new RegExp(`<h1>${view.label}</h1>`), view.path);
    assert.match(html, new RegExp(`<title>${view.label} – LANtern</title>`), view.path);
    // Only the admin navigation counts here; views with their own tabs (Rechte) mark their tab as well.
    const navigation = html.slice(html.indexOf('aria-label="Verwaltung"'), html.indexOf('</nav>', html.indexOf('aria-label="Verwaltung"')));
    const current = [...navigation.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map(([link]) => /href="([^"]+)"/.exec(link)?.[1]);
    assert.deepEqual(current, [view.path], view.path);
  }
  const dashboard = await request('/admin/permissions', { headers: adminHeaders });
  assert.equal(dashboard.status, 200);
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /<th scope="row"><span class="chip" data-color="neutral">Teilnehmer<\/span><\/th>/);
  assert.match(dashboardHtml, /<th scope="row"><span class="chip" data-color="neutral">Redaktion<\/span><\/th>/);
  assert.match(dashboardHtml, /aria-label="Redaktion: Seiten veröffentlichen"/);

  // Admin status follows the membership in the admin group, checked again on every request of the same session.
  const adminMembership = `(SELECT a.id FROM accounts a WHERE a.nickname = 'Martina'), (SELECT admin_group_id FROM installation)`;
  await installation.sql(`INSERT INTO group_memberships (account_id, group_id) VALUES (${adminMembership})`);
  assert.equal((await request('/admin/pages', { headers: participantHeaders })).status, 200);
  await installation.sql(`DELETE FROM group_memberships WHERE (account_id, group_id) = (${adminMembership})`);
  const revoked = await request('/admin/pages', { headers: participantHeaders });
  assert.equal(revoked.status, 403);
});
