// The pages of the running test. They close before its server stops: a page that loses its server shows errors of
// its own, which would fail the test. Kept apart from browser.ts, so integration tests do not load Playwright.
const closers = new Set<() => Promise<unknown>>();

export const closeWithServer = (close: () => Promise<unknown>) => closers.add(close);

export async function closeOpenPages() {
  const open = [...closers];
  closers.clear();
  await Promise.all(open.map((close) => close()));
}
