import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { launchChromium } from '../fixtures/browser';
import { openSession } from '../fixtures/session';
import { startInstalledWebApp } from '../fixtures/web-app';

const password = 'Admin-Test-123';
const cli = fileURLToPath(new URL('../demo/cli.ts', import.meta.url));

// The route of every page under src/app, so that a new view cannot be left out of this check.
const routes = () => readdirSync(new URL('../../src/app/', import.meta.url), { recursive: true, encoding: 'utf8' })
  .map((file) => file.split(sep).join('/'))
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) => `/${file.split('/').slice(0, -1).filter((part) => !part.startsWith('(')).join('/')}`)
  .sort();

test('No view skips a heading level.', async (t) => {
  const { origin, database, filesDir, installation } = await startInstalledWebApp(t, password);
  await promisify(execFile)(process.execPath, ['--conditions=react-server', '--import', 'tsx', cli], {
    env: { ...process.env, ...database, LEETNET_ADMIN_PASSWORD: password, LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0' },
  });
  const id = async (query: string) => {
    const found = (await installation.sql(query)).trim();
    assert.match(found, /^\d+$/, `Demo data has nothing for: ${query}`);
    return found;
  };
  const first = (table: string) => id(`SELECT min(id) FROM ${table}`);
  const tournament = (format: string) => id(`SELECT min(id) FROM tournaments WHERE format = '${format}'`);
  const [account, announcement, page, room, category, knockout, groups, league, leaderboard] = await Promise.all([
    id("SELECT id FROM accounts WHERE nickname = 'Jule'"), first('announcements'), first('pages'), first('chat_rooms'),
    first('file_categories'), tournament('knockout'), tournament('groups'), tournament('round_robin'), tournament('leaderboard'),
  ]);

  // By route: the address that shows it with the demo data.
  const addresses: Record<string, string> = {
    '/': '/', '/account': '/account', '/https': '/https', '/screen': '/screen', '/schedule': '/schedule',
    '/announcements': '/announcements', '/announcements/new': '/announcements/new',
    '/announcements/withdrawn': '/announcements/withdrawn', '/announcements/[id]': `/announcements/${announcement}`,
    '/announcements/[id]/edit': `/announcements/${announcement}/edit`,
    '/chat': '/chat', '/chat/rooms/[id]': `/chat/rooms/${room}`, '/chat/direct/[accountId]': `/chat/direct/${account}`,
    '/files': '/files', '/files/[id]': '/files/999999', '/files/categories/[id]': `/files/categories/${category}`,
    '/pages/all': '/pages/all', '/pages/new': '/pages/new', '/pages/[id]': `/pages/${page}`,
    '/pages/[id]/edit': `/pages/${page}/edit`, '/posts/[id]': '/posts/999999', '/people/[accountId]': `/people/${account}`,
    '/tournaments': '/tournaments', '/tournaments/new': '/tournaments/new', '/tournaments/[id]': `/tournaments/${knockout}`,
    '/tournaments/[id]/edit': `/tournaments/${knockout}/edit`, '/tournaments/[id]/info': `/tournaments/${knockout}/info`,
    '/tournaments/[id]/participants': `/tournaments/${knockout}/participants`,
    '/tournaments/[id]/bracket': `/tournaments/${knockout}/bracket`, '/tournaments/[id]/groups': `/tournaments/${groups}/groups`,
    '/tournaments/[id]/table': `/tournaments/${league}/table`,
    '/tournaments/[id]/leaderboard': `/tournaments/${leaderboard}/leaderboard`,
    '/admin': '/admin', '/admin/settings': '/admin/settings', '/admin/participants': '/admin/participants',
    '/admin/participants/import': '/admin/participants/import', '/admin/permissions': '/admin/permissions',
    '/admin/permissions/groups': '/admin/permissions/groups', '/admin/chat-rooms': '/admin/chat-rooms',
    '/admin/files': '/admin/files', '/admin/files/downloads': '/admin/files/downloads',
    '/admin/files/uploads': '/admin/files/uploads', '/admin/pages': '/admin/pages', '/admin/pages/new': '/admin/pages/new',
    '/admin/pages/[id]/edit': `/admin/pages/${page}/edit`, '/admin/announcements': '/admin/announcements',
    '/admin/announcements/new': '/admin/announcements/new',
    '/admin/announcements/[id]/edit': `/admin/announcements/${announcement}/edit`, '/admin/screen': '/admin/screen',
    '/admin/log': '/admin/log', '/admin/components': '/admin/components',
  };
  assert.deepEqual(Object.keys(addresses).sort(), routes());

  const browser = await launchChromium({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  t.after(() => browser.close());
  const skipped: string[] = [];
  const check = async (view: Awaited<ReturnType<typeof browser.newPage>>, path: string, who: string) => {
    await view.goto(`${origin}${path}`);
    await view.waitForLoadState('networkidle');
    const headings = await view.evaluate(() => [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
      // Headings inside a text someone wrote are that author's.
      .filter((heading) => heading.checkVisibility() && !heading.closest('.markdown'))
      .map((heading) => ({ level: Number(heading.tagName[1]), text: heading.textContent ?? '' })));
    assert.ok(headings.length > 0, `${who} ${path} has no heading`);
    headings.forEach(({ level, text }, index) => {
      const before = headings[index - 1]?.level ?? 0;
      if (level > before + 1) skipped.push(`${who} ${path}: h${before || '-'} → h${level} "${text}"`);
    });
  };

  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await check(visitor, '/', 'visitor');
  const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await openSession(admin, origin, 'Admin', password);
  for (const path of Object.values(addresses)) await check(admin, path, 'admin');
  // What a participant sees differs on these.
  const participant = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await openSession(participant, origin, 'Jule', password);
  for (const path of ['/', '/account', `/tournaments/${knockout}`, `/tournaments/${leaderboard}/leaderboard`, '/schedule']) {
    await check(participant, path, 'participant');
  }

  assert.deepEqual(skipped, []);
});
