// A signed-in page without the sign-in form. Only the tests of signing in use the form.
import assert from 'node:assert/strict';
import type { Page } from 'playwright';

// Signs in through POST /login, which leaves the cookies in the page's context, and opens the page the form
// would have led to.
export async function openSession(page: Page, origin: string, nickname: string, password: string) {
  const response = await page.context().request.post(new URL('/login', origin).href, {
    headers: { Origin: origin }, form: { nickname, password }, maxRedirects: 0,
  });
  assert.equal(response.headers()['location'], '/account', `Sign-in of ${nickname} failed`);
  await page.goto(new URL('/account', origin).href);
  // A key press or click before React has taken over is lost. The form's redirect found the scripts in the cache,
  // here they may still be loading.
  await page.waitForFunction(() => [...document.querySelectorAll('button')]
    .some((button) => Object.keys(button).some((key) => key.startsWith('__reactProps'))));
}
