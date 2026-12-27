import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Locator } from 'playwright';
import type { TestBrowser } from './browser';

const folder = new URL('../browser/screenshots/', import.meta.url);

// Compares a screenshot of `target` with the reference picture in tests/browser/screenshots/. Both are
// decoded by the browser, so no image library is needed. A few pixels may differ (anti-aliasing).
// LEETNET_UPDATE_SCREENSHOTS=1 writes new references; a missing reference is written and fails once.
export async function assertSameLook(browser: TestBrowser, target: Locator, name: string) {
  const actual = await target.screenshot({ animations: 'disabled', caret: 'hide' });
  const file = new URL(`${name}.png`, folder);
  const update = process.env.LEETNET_UPDATE_SCREENSHOTS === '1';
  if (update || !existsSync(file)) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, actual);
    assert.ok(update, `Reference ${name}.png did not exist and was written; check it and run the test again.`);
    return;
  }
  const page = await browser.newPage();
  try {
    // tsx keeps function names with a helper that the browser does not know.
    await page.evaluate('globalThis.__name = (value) => value');
    const result = await page.evaluate(async ([expected, got]) => {
      const load = async (base64: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        return { width: image.width, height: image.height, data: context.getImageData(0, 0, image.width, image.height).data };
      };
      const [a, b] = await Promise.all([load(expected!), load(got!)]);
      if (a.width !== b.width || a.height !== b.height) return { size: `${a.width}x${a.height} → ${b.width}x${b.height}`, share: 1 };
      let different = 0;
      for (let at = 0; at < a.data.length; at += 4) {
        if ([0, 1, 2].some((channel) => Math.abs(a.data[at + channel]! - b.data[at + channel]!) > 16)) different += 1;
      }
      return { size: `${a.width}x${a.height}`, share: different / (a.width * a.height) };
    }, [readFileSync(file).toString('base64'), actual.toString('base64')]);
    if (result.share > 0.001) {
      const failed = new URL(`../../.cache/screenshot-failures/${name}.png`, import.meta.url);
      mkdirSync(new URL('./', failed), { recursive: true });
      writeFileSync(failed, actual);
      assert.fail(`${name} differs from its reference (${result.size}, ${(result.share * 100).toFixed(2)} % of the pixels); see .cache/screenshot-failures/${name}.png`);
    }
  } finally {
    await page.close();
  }
}
