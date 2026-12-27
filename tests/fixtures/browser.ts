import { chromium, type Browser, type LaunchOptions } from 'playwright';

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

// Every page speaks German unless it asks otherwise, whatever the language of the machine running the tests.
// What the Content-Security-Policy blocks on any page fails the test when it closes the browser.
export async function launchChromium(options: LaunchOptions = {}): Promise<Browser> {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    ...options,
  });
  const violations: string[] = [];
  const newContext = browser.newContext.bind(browser);
  const newPage = browser.newPage.bind(browser);
  const close = browser.close.bind(browser);
  // browser.newPage() creates its context through newContext() too.
  browser.newContext = async (context) => {
    const created = await newContext({ locale: 'de-DE', ...context });
    created.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) violations.push(`${message.page()?.url()}: ${message.text()}`);
    });
    return created;
  };
  browser.newPage = (page) => newPage({ locale: 'de-DE', ...page });
  browser.close = async (options) => {
    await close(options);
    const blocked = violations.splice(0);
    if (blocked.length > 0) throw new Error(`Blocked by the Content-Security-Policy:\n${blocked.join('\n')}`);
  };
  return browser;
}
