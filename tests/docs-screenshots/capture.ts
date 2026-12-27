// Takes the screenshots that the documentation shows, under docs/screenshots/<language>/. Not part of a test suite;
// start it with `npm run docs:screenshots`. It runs the production build on a fresh database with the demo party of
// tests/demo/ and demo-data.ts and a clock that stands at its time, so a new run only replaces the pictures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { languages } from '../../src/domain/i18n/languages';
import { defaultSkin, skins, type SkinId } from '../../src/domain/skins';
import { launchChromium, type TestBrowser } from '../fixtures/browser';
import { interactive } from '../fixtures/user-menu';
import { startInstalledWebApp } from '../fixtures/web-app';
import { demoParticipant } from '../demo/party';
import { demoData, demoNow } from './demo-data';

const password = 'Admin-Test-123';
const folder = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
const clock = new URL('fake-clock.mjs', import.meta.url).href;
const seed = fileURLToPath(new URL('../demo/cli.ts', import.meta.url));

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

type View = {
  name: string;
  role: 'admin' | 'participant';
  path: string;
  // Opens the panel or dialog the picture is about.
  open?: (page: Page) => Promise<void>;
  // Beside the default skin at 1440 px.
  skins?: boolean;
  phone?: boolean;
  // The projector view: the slides that are hidden, so that the wanted one comes first. These views come last,
  // because other participants are online while they are taken.
  hidden?: string[];
};

const click = async (page: Page, name: string | RegExp) => {
  const target = page.getByRole('button', { name, exact: true }).or(page.getByRole('link', { name, exact: true }))
    .filter({ visible: true }).first();
  await (await interactive(target)).click();
};

const views: View[] = [
  { name: 'home', role: 'participant', path: '/', skins: true, phone: true },
  { name: 'chat', role: 'participant', path: '/chat/rooms/1', skins: true, phone: true },
  { name: 'files', role: 'participant', path: '/files/categories/1', skins: true },
  { name: 'notifications', role: 'participant', path: '/', open: (page) => click(page, /^(Benachrichtigungen|Notifications)\b.*/) },
  { name: 'page', role: 'participant', path: '/pages/1' },
  { name: 'schedule', role: 'participant', path: '/schedule', phone: true },
  { name: 'tournament', role: 'participant', path: '/tournaments/1/bracket', skins: true },
  { name: 'admin-participants', role: 'admin', path: '/admin/participants', open: (page) => click(page, new RegExp(`@${demoParticipant}\\b`)) },
  { name: 'admin-permissions', role: 'admin', path: '/admin/permissions' },
  { name: 'account', role: 'participant', path: '/account' },
  { name: 'poll', role: 'participant', path: '/announcements/:poll' },
  { name: 'projector', role: 'admin', path: '/screen', hidden: [] },
  {
    name: 'projector-numbers', role: 'admin', path: '/screen',
    hidden: ['programme', 'announcements', 'polls', 'tournaments', 'results'],
  },
];

// Signed in with a page open while the projector pictures are taken, so that somebody is online.
const crowd = ['Tobi', 'Kabelsalat', 'Pixel', 'Nova', 'Byte', 'Mimi', 'Rocket'];

// What the participant has read before a picture, as the demo party left it: some direct chats are unread, and the
// system room opens at its end.
const readState = `
DELETE FROM chat_read_states;
INSERT INTO chat_read_states SELECT * FROM demo_read_states;`;

// Every picture of a view: its file name without the extension, the skin and the viewport.
const variants = (view: View) => [
  { file: view.name, skin: defaultSkin, size: desktop },
  ...(view.skins ? skins.filter(({ id }) => id !== defaultSkin).map(({ id }) => ({ file: `${view.name}-${id}`, skin: id as SkinId, size: desktop })) : []),
  ...(view.phone ? [{ file: `${view.name}-mobile`, skin: defaultSkin, size: phone }] : []),
];

// Playwright only writes PNG and JPEG; the browser itself encodes the much smaller WebP.
async function webpEncoder(browser: TestBrowser) {
  const page = await browser.newPage();
  return async (png: Buffer) => Buffer.from(await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    return canvas.toDataURL('image/webp', 0.9).split(',')[1]!;
  }, png.toString('base64')), 'base64');
}

test('screenshots for the documentation', async (t) => {
  // Software rendering on one thread, so two runs paint the same pixels.
  const browser = await launchChromium({ args: ['--disable-gpu', '--disable-partial-raster', '--disable-skia-runtime-opts', '--num-raster-threads=1'] });
  t.after(() => browser.close());
  const encode = await webpEncoder(browser);

  for (const language of languages) {
    const { origin, installation, database, filesDir } = await startInstalledWebApp(t, password, {
      env: { NODE_OPTIONS: `--import ${clock}`, LEETNET_DEMO_NOW: demoNow },
    });
    const filledAt = new Date();
    filledAt.setSeconds(0, 0);
    execFileSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', seed, language, filledAt.toISOString()], {
      env: { ...process.env, ...database, LEETNET_ADMIN_PASSWORD: password, LEETNET_FILES_DIR: filesDir, LEETNET_FILES_RESERVE_MB: '0' },
      stdio: 'inherit',
    });
    await installation.sql(demoData(language, filledAt));
    // The open poll that ends first is the pizza order.
    const [poll] = (await installation.sql(
      `SELECT announcement_id FROM announcement_polls WHERE ends_at > '${demoNow}' ORDER BY ends_at`)).split('\n');
    await installation.sql(`UPDATE accounts SET language = '${language}'`);

    const contexts = new Map<View['role'], Awaited<ReturnType<TestBrowser['newContext']>>>();
    const signIn = async (nickname: string) => {
      const context = await browser.newContext({
        reducedMotion: 'reduce', locale: language === 'de' ? 'de-DE' : 'en-US', timezoneId: 'Europe/Berlin',
      });
      // tsx keeps function names with a helper that the browser does not know.
      await context.addInitScript('globalThis.__name = (value) => value;');
      await context.clock.setFixedTime(demoNow);
      const response = await context.request.post(`${origin}/login`, {
        headers: { Origin: origin }, form: { nickname, password }, maxRedirects: 0,
      });
      assert.equal(response.status(), 303, `Sign-in as ${nickname} failed.`);
      return context;
    };
    contexts.set('admin', await signIn('Admin'));
    contexts.set('participant', await signIn(demoParticipant));
    let online = false;

    rmSync(folder + language, { recursive: true, force: true });
    mkdirSync(folder + language, { recursive: true });
    for (const view of views) {
      if (view.hidden) {
        await installation.sql(`UPDATE installation SET screen_hidden_parts = '{${view.hidden.join(',')}}'`);
        if (!online) {
          for (const nickname of crowd) await (await (await signIn(nickname)).newPage()).goto(origin);
          // Longer than the delay until the presence of the earlier pictures has ended and the new one shows.
          await new Promise((resolve) => setTimeout(resolve, 10_000));
          online = true;
        }
      }
      for (const { file, skin, size } of variants(view)) {
        // Every picture starts from the same read state, although opening a chat or the bell reads it.
        await installation.sql(readState);
        const page = await contexts.get(view.role)!.newPage();
        await page.setViewportSize(size);
        const response = await page.goto(origin + view.path.replace(':poll', poll!));
        assert.equal(response!.status(), 200, `${view.path} failed.`);
        await page.waitForLoadState('networkidle');
        await page.evaluate((id) => { document.documentElement.dataset.skin = id; }, skin);
        if (view.open) {
          await view.open(page);
          await page.waitForLoadState('networkidle');
        }
        // The controls of the projector view hide after 3 seconds without input.
        if (view.hidden) await page.locator('.screen-idle').waitFor();
        await page.evaluate(() => document.fonts.ready);
        // The server's clock runs on, so how far it got depends on the machine.
        if (view.hidden) await page.locator('.screen-clock').evaluate((clock) => { clock.textContent = '15:40'; });
        // Loading placeholders and late content appear after 300 ms.
        await page.waitForTimeout(800);
        const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
        writeFileSync(`${folder}${language}/${file}.webp`, await encode(png));
        await page.close();
      }
    }
  }
});
