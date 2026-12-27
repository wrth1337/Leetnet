import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Page } from 'playwright';
import { launchChromium } from '../fixtures/browser';
import { openSession } from '../fixtures/session';
import { openAdminArea, openSidebar, openUserMenuEntry } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';

// Switches, checkboxes and radios that a tap of 44 × 44 px around their middle does not fully reach. The middle of
// a checkbox or radio is that of its label. A probe counts if it lands on the control or inside its label.
async function smallTargets(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    let count = 0;
    for (const control of document.querySelectorAll<HTMLElement>('input[type=checkbox], input[type=radio], [role=switch]')) {
      if (!control.checkVisibility()) continue;
      count += 1;
      const target = control.closest('label') ?? control;
      target.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = target.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const missed = [[-21, -21], [21, -21], [-21, 21], [21, 21]].some(([dx, dy]) => {
        const hit = document.elementFromPoint(x + dx!, y + dy!);
        return !hit || !target.contains(hit);
      });
      if (missed) found.push(control.ariaLabel || control.closest('label')?.textContent || control.getAttribute('name') || control.outerHTML);
    }
    return { count, found };
  });
}

async function expectTouchTargets(page: Page, where: string) {
  const { count, found } = await smallTargets(page);
  assert.ok(count > 0, `${where} has no switch, checkbox or radio`);
  assert.deepEqual(found, [], `${where}: smaller than 44 px`);
}

async function openAdminView(page: Page, name: string, path: string) {
  await openSidebar(page);
  const link = page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name, exact: true });
  await Promise.all([page.waitForURL(`**/admin/${path}`), link.press('Enter')]);
  await page.getByRole('heading', { level: 1, name }).waitFor();
}

test('At 390 px every switch, checkbox and radio can be tapped on at least 44 × 44 px.', async (t) => {
  const { origin } = await startInstalledWebApp(t, 'Admin-Test-123');
  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await openSession(page, origin, 'Admin', 'Admin-Test-123');

  await openUserMenuEntry(page, 'Mein Konto');
  await page.waitForLoadState('networkidle');
  await expectTouchTargets(page, 'My account');

  await Promise.all([page.waitForURL('**/admin/settings'), openAdminArea(page)]);
  await expectTouchTargets(page, 'Settings');

  await openAdminView(page, 'Rechte', 'permissions');
  await expectTouchTargets(page, 'Permissions');

  await openAdminView(page, 'Beamer-Ansicht', 'screen');
  await expectTouchTargets(page, 'Projector view');

  await openAdminView(page, 'Ankündigungen', 'announcements');
  await Promise.all([page.waitForURL('**/admin/announcements/new'), page.getByRole('link', { name: 'Ankündigung verfassen' }).press('Enter')]);
  await page.waitForLoadState('networkidle');
  await page.getByRole('radio', { name: 'Nur ausgewählte Gruppen' }).check();
  await page.getByRole('button', { name: 'Umfrage hinzufügen' }).press('Enter');
  await page.getByRole('checkbox', { name: 'Mehrere Antworten erlaubt' }).waitFor();
  await expectTouchTargets(page, 'Announcement editor');
});
