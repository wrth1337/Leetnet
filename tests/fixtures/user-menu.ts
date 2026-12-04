import type { Locator, Page } from 'playwright';

// The sidebar and its menus need their client code. Waits until React has taken over the button,
// because a key press before that is lost.
export async function interactive(button: Locator) {
  const element = await button.elementHandle();
  await button.page().waitForFunction((node) => Object.keys(node!).some((key) => key.startsWith('__reactProps')), element);
  return button;
}

// Narrow screens keep the sidebar behind this button; on wide ones it is there already.
export async function openSidebar(page: Page) {
  await page.locator('.app-sidebar').waitFor();
  const toggle = page.getByRole('button', { name: 'Menü', exact: true });
  if (await toggle.count() === 0 || await toggle.getAttribute('aria-expanded') === 'true') return;
  await (await interactive(toggle)).press('Enter');
}

// "Mein Konto" and "Abmelden" live in the user menu at the bottom of the sidebar. Operated by keyboard.
export async function openUserMenuEntry(page: Page, name: 'Mein Konto' | 'Abmelden') {
  await openSidebar(page);
  const button = await interactive(page.getByRole('button', { name: /^Benutzermenü:/ }));
  await button.press('Enter');
  await page.getByRole(name === 'Abmelden' ? 'button' : 'link', { name, exact: true }).and(page.locator('.user-menu *')).press('Enter');
}

// The admin views are a section of the sidebar. Enters it at "Einstellungen", by keyboard.
export async function openAdminArea(page: Page) {
  await openSidebar(page);
  await Promise.all([
    page.waitForURL('**/admin/settings'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Einstellungen', exact: true }).press('Enter'),
  ]);
}
