import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getByLabelText, getByRole } from '@testing-library/dom';
import { JSDOM } from 'jsdom';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoginForm } from '../../src/ui/login-form';

test('The login form posts labeled fields and associates them with the error message.', (t) => {
  const dom = new JSDOM(renderToStaticMarkup(<LoginForm message="Nickname oder Passwort ist ungültig." />));
  t.after(() => dom.window.close());

  const panel = getByRole(dom.window.document.body, 'region', { name: 'Anmeldung' });
  const nickname = getByRole(panel, 'textbox', { name: 'Nickname' });
  const password = getByLabelText(panel, 'Passwort');
  const button = getByRole(panel, 'button', { name: 'Anmelden' });
  const message = getByRole(panel, 'alert');
  const form = button.closest('form');

  assert.equal(nickname.getAttribute('type'), 'text');
  assert.equal(nickname.getAttribute('name'), 'nickname');
  assert.equal(nickname.getAttribute('autocomplete'), 'username');
  assert.ok(nickname.hasAttribute('required'));
  assert.equal(password.getAttribute('type'), 'password');
  assert.equal(password.getAttribute('name'), 'password');
  assert.equal(password.getAttribute('autocomplete'), 'current-password');
  assert.ok(password.hasAttribute('required'));
  assert.equal(button.getAttribute('type'), 'submit');
  assert.equal(button.hasAttribute('disabled'), false);
  assert.ok(form);
  assert.equal(form.getAttribute('action'), '/login');
  assert.equal(form.getAttribute('method'), 'post');
  assert.equal(form.getAttribute('aria-describedby'), message.id);
});

test('The login form passes a return path on, and only if there is one.', (t) => {
  const field = (returnPath?: string) => {
    const dom = new JSDOM(renderToStaticMarkup(<LoginForm returnPath={returnPath} />));
    t.after(() => dom.window.close());
    return dom.window.document.querySelector<HTMLInputElement>('input[name="next"]');
  };
  assert.equal(field(), null);
  assert.equal(field('/chat')?.value, '/chat');
  assert.equal(field('/chat')?.type, 'hidden');
});
