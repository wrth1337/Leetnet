import { chromium, type Browser, type LaunchOptions } from 'playwright';

// Every page speaks German unless it asks otherwise, whatever the language of the machine running the tests.
export async function launchChromium(options: LaunchOptions = {}): Promise<Browser> {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    ...options,
  });
  const newContext = browser.newContext.bind(browser);
  const newPage = browser.newPage.bind(browser);
  browser.newContext = (context) => newContext({ locale: 'de-DE', ...context });
  browser.newPage = (page) => newPage({ locale: 'de-DE', ...page });
  return browser;
}
