// Browser measurements of `npm run perf`: JavaScript and CSS transferred per route (gzip) and the Web Vitals of the
// main views, taken with Playwright against the production build and the large database.
import { gzipSync } from 'node:zlib';
import { launchChromium } from '../fixtures/browser';
import type { Ids } from './targets';

export type View = { name: string; path: string; role: 'admin' | 'participant' };
export type AssetResult = { name: string; scriptFiles: number; scriptKb: number; specificKb: number; styleKb: number };
export type VitalsResult = { name: string; lcpMs: number; inpMs: number; cls: number };

export const views = (ids: Ids): View[] => [
  { name: '/', path: '/', role: 'participant' },
  { name: '/chat', path: `/chat/rooms/${ids.busyRoom}`, role: 'participant' },
  { name: '/chat/direct/[accountId]', path: `/chat/direct/${ids.conversationPartner}`, role: 'participant' },
  { name: '/announcements', path: '/announcements', role: 'participant' },
  { name: '/announcements/[id]', path: `/announcements/${ids.announcement}`, role: 'participant' },
  { name: '/files', path: '/files', role: 'participant' },
  { name: '/pages/[id]', path: `/pages/${ids.page}`, role: 'participant' },
  { name: '/schedule', path: '/schedule', role: 'participant' },
  { name: '/tournaments', path: '/tournaments', role: 'participant' },
  { name: '/tournaments/[id] (K.-o.)', path: `/tournaments/${ids.knockout}`, role: 'admin' },
  { name: '/people/[accountId]', path: `/people/${ids.account}`, role: 'participant' },
  { name: '/admin/participants', path: '/admin/participants', role: 'admin' },
];

const runs = 3;
const kb = (bytes: number) => Math.round(bytes / 102.4) / 10;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const gzipped = (body: Buffer) => gzipSync(body, { level: 6 }).length;

// Observers run before the page's own scripts. INP is the longest interaction, as there are only a few.
const observers = `
window.__vitals = { lcp: 0, cls: 0, inp: 0 };
new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__vitals.lcp = e.startTime; })
  .observe({ type: 'largest-contentful-paint', buffered: true });
new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__vitals.cls += e.value; })
  .observe({ type: 'layout-shift', buffered: true });
new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.interactionId > 0) window.__vitals.inp = Math.max(window.__vitals.inp, e.duration); })
  .observe({ type: 'event', durationThreshold: 16, buffered: true });
`;

export async function measureBrowser(origin: string, cookies: Record<'admin' | 'participant', string>, list: View[]) {
  const browser = await launchChromium();
  const files = new Map<string, Map<string, { gzip: number; kind: 'script' | 'style' }>>();
  const vitals: VitalsResult[] = [];
  try {
    for (const view of list) {
      const samples: { lcp: number; inp: number; cls: number }[] = [];
      for (let run = 0; run < runs; run++) {
        // A new context has an empty cache, so every run is a first visit.
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const [name, value] = cookies[view.role].split('=');
        await context.addCookies([{ name: name!, value: value!, url: origin }]);
        await context.addInitScript(observers);
        const page = await context.newPage();
        const loaded = new Map<string, { gzip: number; kind: 'script' | 'style' }>();
        const reading: Promise<void>[] = [];
        page.on('response', (response) => {
          const type = response.request().resourceType();
          if ((type !== 'script' && type !== 'stylesheet') || !response.url().startsWith(origin)) return;
          reading.push(response.body().then((body) => {
            loaded.set(new URL(response.url()).pathname, { gzip: gzipped(body), kind: type === 'script' ? 'script' : 'style' });
          }, () => undefined));
        });
        await page.goto(new URL(view.path, origin).href, { waitUntil: 'load', timeout: 60_000 });
        await page.waitForTimeout(1000);
        await page.locator('main').first().click({ position: { x: 4, y: 4 }, force: true }).catch(() => undefined);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await page.waitForTimeout(400);
        const result = await page.evaluate(() => (window as unknown as { __vitals: { lcp: number; inp: number; cls: number } }).__vitals);
        await Promise.all(reading);
        samples.push(result);
        if (run === 0) files.set(view.name, loaded);
        await context.close();
      }
      vitals.push({ name: view.name, lcpMs: Math.round(median(samples.map((s) => s.lcp))), inpMs: Math.round(median(samples.map((s) => s.inp))),
        cls: Math.round(median(samples.map((s) => s.cls)) * 1000) / 1000 });
      console.log(`${view.name.padEnd(40)} LCP ${vitals.at(-1)!.lcpMs} ms, INP ${vitals.at(-1)!.inpMs} ms, CLS ${vitals.at(-1)!.cls}`);
    }
  } finally {
    await browser.close();
  }

  // Route-specific: JavaScript that not every measured route loads. The rest is shared by all of them.
  const scripts = [...files.values()].map((loaded) => new Set([...loaded].filter(([, file]) => file.kind === 'script').map(([path]) => path)));
  const shared = new Set([...scripts[0] ?? []].filter((path) => scripts.every((set) => set.has(path))));
  const assets: AssetResult[] = [...files].map(([name, loaded]) => {
    const all = [...loaded];
    const js = all.filter(([, file]) => file.kind === 'script');
    return {
      name, scriptFiles: js.length,
      scriptKb: kb(js.reduce((sum, [, file]) => sum + file.gzip, 0)),
      specificKb: kb(js.filter(([path]) => !shared.has(path)).reduce((sum, [, file]) => sum + file.gzip, 0)),
      styleKb: kb(all.filter(([, file]) => file.kind === 'style').reduce((sum, [, file]) => sum + file.gzip, 0)),
    };
  });
  return { assets, vitals };
}
