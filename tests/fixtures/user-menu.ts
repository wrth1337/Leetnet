import type { Locator, Page } from 'playwright';

// The header menus need their client code. Waits until React has taken over the button,
// because a key press before that is lost.
export async function interactive(button: Locator) {
  const element = await button.elementHandle();
  await button.page().waitForFunction((node) => Object.keys(node!).some((key) => key.startsWith('__reactProps')), element);
  return button;
}

// "Mein Konto", "Verwaltung" and "Abmelden" live in the user menu of the header. Operated by keyboard.
export async function openUserMenuEntry(page: Page, name: 'Mein Konto' | 'Verwaltung' | 'Abmelden') {
  const button = await interactive(page.getByRole('button', { name: /^Benutzermenü:/ }));
  await button.press('Enter');
  await page.getByRole(name === 'Abmelden' ? 'button' : 'link', { name, exact: true }).and(page.locator('.user-menu *')).press('Enter');
}

// Narrow screens keep the main navigation behind this button.
export async function openMainMenu(page: Page) {
  await (await interactive(page.getByRole('button', { name: 'Menü', exact: true }))).press('Enter');
}
