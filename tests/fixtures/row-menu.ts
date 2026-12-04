import type { Locator, Page } from 'playwright';
import { interactive } from './user-menu';

// Opens the actions of one table row by keyboard; the entries are only reachable while it is open.
export async function openRowMenu(scope: Page | Locator, name: string) {
  const button = await interactive(scope.getByRole('button', { name: `Aktionen: ${name}`, exact: true }));
  await button.press('Enter');
}
