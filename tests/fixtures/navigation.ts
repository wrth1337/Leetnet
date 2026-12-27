import type { Page } from 'playwright';

// Main navigation of a fresh installation with every feature enabled. A new entry is added here only.
export const mainNavigation = ['Startseite', 'Chat', 'Dateien', 'Ankündigungen', 'Programm', 'Turniere'];

export async function openFiles(page: Page, origin: string) {
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await Promise.all([page.waitForURL(`${origin}/files`), navigation.getByRole('link', { name: 'Dateien', exact: true }).click()]);
}
