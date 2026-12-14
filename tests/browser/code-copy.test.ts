import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchChromium } from '../fixtures/browser';
import { startInstalledWebApp } from '../fixtures/web-app';
import { interactive } from '../fixtures/user-menu';

test('Code in an announcement and a comment is copied over plain http.', async (t) => {
  const { origin, installation } = await startInstalledWebApp(t, 'Admin-Test-123');
  await installation.sql(`INSERT INTO announcements (author_id, title, body)
    SELECT initial_admin_id, 'Spielserver', E'Server: \`10.0.0.5:27015\`\\n\\n\`\`\`\\nconnect 10.0.0.5\\npassword lan\\n\`\`\`' FROM installation`);
  // A LAN address is no secure context, 127.0.0.1 would be one: the app is reached under a name of its own.
  const browser = await launchChromium({ args: ['--host-resolver-rules=MAP leetnet.test 127.0.0.1'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const address = origin.replace('127.0.0.1', 'leetnet.test');

  await page.goto(address);
  assert.equal(await page.evaluate(() => window.isSecureContext || Boolean(navigator.clipboard)), false);
  await page.getByLabel('Nickname').fill('Admin');
  await page.getByLabel('Passwort').fill('Admin-Test-123');
  await Promise.all([page.waitForURL('**/account'), page.getByLabel('Passwort').press('Enter')]);
  await page.goto(address);
  await Promise.all([
    page.waitForURL('**/announcements/*'),
    page.getByRole('region', { name: 'Ankündigungen' }).getByRole('link', { name: 'Spielserver' }).press('Enter'),
  ]);

  const comments = page.getByRole('region', { name: /^Kommentare/ });
  const submit = await interactive(comments.getByRole('button', { name: 'Kommentieren' }));
  const field = comments.getByLabel('Dein Kommentar');
  // What is on the clipboard shows by pasting it into the comment field.
  const paste = async () => {
    await field.fill('');
    await field.press('Control+v');
    return field.inputValue();
  };

  const inline = page.getByRole('button', { name: '„10.0.0.5:27015“ kopieren' });
  await inline.press('Enter');
  const confirmation = page.getByRole('status').filter({ hasText: 'Kopiert' });
  await confirmation.waitFor();
  assert.equal(await inline.evaluate((node) => node === document.activeElement), true);
  assert.equal(await paste(), '10.0.0.5:27015');

  await confirmation.waitFor({ state: 'detached' });
  const block = page.getByRole('button', { name: 'Codeblock kopieren' });
  await block.click();
  await block.getByText('Kopiert').waitFor();
  assert.equal(await paste(), 'connect 10.0.0.5\npassword lan');

  await field.fill('Voice: `ts.lan`');
  await submit.press('Enter');
  await comments.getByRole('button', { name: '„ts.lan“ kopieren' }).click();
  await comments.getByRole('status').filter({ hasText: 'Kopiert' }).waitFor();
  assert.equal(await paste(), 'ts.lan');

  await page.setViewportSize({ width: 390, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});
