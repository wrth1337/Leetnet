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

// "My account" and "Sign out" live in the user menu at the bottom of the sidebar. Operated by keyboard.
export async function openUserMenuEntry(page: Page, name: 'Mein Konto' | 'Abmelden') {
  await openSidebar(page);
  const button = await interactive(page.getByRole('button', { name: /^Benutzermenü:/ }));
  await button.press('Enter');
  await page.getByRole(name === 'Abmelden' ? 'button' : 'link', { name, exact: true }).and(page.locator('.user-menu *')).press('Enter');
}

// The skins sit below "Skin: …" in the user menu. Operated by keyboard up to the option.
export async function skinInUserMenu(page: Page, name: 'Catppuccin Mocha' | 'CS 1.6' | 'MMO' | 'RTS') {
  await openSidebar(page);
  const button = await interactive(page.getByRole('button', { name: /^Benutzermenü:/ }));
  await button.press('Enter');
  await page.getByRole('button', { name: /^Skin:/ }).press('Enter');
  return page.getByRole('radio', { name, exact: true }).and(page.locator('.user-menu *'));
}

// The language sits below "Sprache: …" in the user menu. Operated by keyboard up to the option.
export async function languageInUserMenu(page: Page, name: 'Deutsch' | 'English') {
  await openSidebar(page);
  const button = await interactive(page.getByRole('button', { name: /^(Benutzermenü|User menu):/ }));
  await button.press('Enter');
  const entry = page.getByRole('button', { name: /^(Sprache|Language):/ });
  await entry.press('Enter');
  return page.getByRole('radio', { name, exact: true });
}

// The admin views are a section of the sidebar. Enters it at "Settings", by keyboard.
export async function openAdminArea(page: Page) {
  await openSidebar(page);
  await Promise.all([
    page.waitForURL('**/admin/settings'),
    page.getByRole('navigation', { name: 'Verwaltung' }).getByRole('link', { name: 'Einstellungen', exact: true }).press('Enter'),
  ]);
}
