import { after } from 'node:test';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type LaunchOptions } from 'playwright';
import { closeWithServer } from './open-pages';

// Retries an assertion about something the page does not show, such as a database row, until it holds.
export async function eventually(assertion: () => Promise<unknown>, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await assertion();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

// One Chromium per test file: starting it for every test costs more than most tests need. Root hook of the file.
let shared: Promise<Browser> | undefined;
after(async () => { await (await shared)?.close(); });

const launch = (options: LaunchOptions) => chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  ...options,
});

export type TestBrowser = Pick<Browser, 'newContext' | 'newPage' | 'close'>;

// The browser of one test: its contexts are its own, and close() closes exactly those. Launch arguments get a
// Chromium of their own, which close() ends.
// Every page speaks German unless it asks otherwise, whatever the language of the machine running the tests.
// What the Content-Security-Policy blocks on any page fails the test when it closes the browser.
export async function launchChromium(options: LaunchOptions = {}): Promise<TestBrowser> {
  const own = Object.entries(options).some(([name, value]) => name !== 'executablePath' && value !== undefined);
  const running = own ? await launch(options) : await (shared ??= launch(options));
  const contexts: BrowserContext[] = [];
  const violations: string[] = [];
  const newContext = async (context?: BrowserContextOptions) => {
    const created = await running.newContext({ locale: 'de-DE', ...context });
    contexts.push(created);
    closeWithServer(() => created.close());
    created.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) violations.push(`${message.page()?.url()}: ${message.text()}`);
    });
    return created;
  };
  return {
    newContext,
    newPage: async (page) => (await newContext(page)).newPage(),
    close: async () => {
      await Promise.all(contexts.splice(0).map((context) => context.close()));
      if (own) await running.close();
      const blocked = violations.splice(0);
      if (blocked.length > 0) throw new Error(`Blocked by the Content-Security-Policy:\n${blocked.join('\n')}`);
    },
  };
}
