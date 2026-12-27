import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { openSession } from '../fixtures/session';
import { openAdminArea } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

test('An admin reaches the log through the administration, filters it, sees new entries arrive and follows a target.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await openSession(page, origin, 'Admin', 'Admin-Test-123');
  await openAdminArea(page);
  await page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Protokoll' }).press('Enter');
  await page.getByRole('heading', { level: 1, name: 'Protokoll' }).waitFor();
  await page.getByText('Noch keine Einträge.').waitFor();

  // 60 entries, written behind the back of the app like those of a backup, appear without reloading.
  await installation.sql(`INSERT INTO admin_events (created_at, action, target_kind, summary)
    SELECT CURRENT_TIMESTAMP - interval '1 hour', 'backup.created', 'backup', 'Older entry ' || n FROM generate_series(1, 60) n`);
  const lines = page.getByRole('list', { name: 'Verwaltungsaktionen' }).getByRole('listitem');
  await lines.first().waitFor();
  // The end of the list comes into view and the older part follows.
  await lines.last().scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Ältere Einträge laden' }).scrollIntoViewIfNeeded().catch(() => undefined);
  await lines.filter({ hasText: /Older entry 1$/ }).waitFor();
  assert.equal(await lines.count(), 60);

  await installation.sql(`INSERT INTO groups (name) VALUES ('Orga');
    INSERT INTO admin_events (actor_id, actor_name, action, target_kind, target_id, target_name, summary)
    SELECT a.id, a.nickname, 'group.created', 'group', g.id, g.name, 'Created group "Orga" (#' || g.id || ')'
    FROM accounts a, groups g WHERE a.nickname = 'Admin' AND g.name = 'Orga'`);
  await lines.first().filter({ hasText: 'Created group' }).waitFor();

  const search = page.getByRole('searchbox', { name: 'Protokoll durchsuchen' });
  await search.fill('nichts davon');
  await page.getByText('Kein Eintrag passt zu Suche und Filtern.').waitFor();
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).press('Enter');
  await lines.first().waitFor();

  await page.getByRole('button', { name: 'Art: Alle' }).press('Enter');
  await page.getByRole('button', { name: 'Gruppen', exact: true }).press('Enter');
  await lines.filter({ hasText: 'Older entry' }).first().waitFor({ state: 'detached' });
  assert.equal(await lines.count(), 1);
  assert.match(await lines.first().innerText(), /Admin[\s\S]*group\.created[\s\S]*Created group "Orga"/);

  await lines.first().getByRole('link', { name: /^"Orga" \(#\d+\)$/ }).press('Enter');
  await page.waitForURL('**/admin/permissions/groups?group=*');
});
