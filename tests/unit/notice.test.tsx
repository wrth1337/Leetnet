import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Notice } from '../../src/ui/components/notice';

test('Errors are alerts, success and hints are status messages, and each carries a decorative icon.', () => {
  const expected = [['error', 'alert'], ['success', 'status'], ['info', 'status']] as const;
  for (const [kind, role] of expected) {
    const html = renderToStaticMarkup(<Notice kind={kind} id="message">Text</Notice>);
    assert.match(html, new RegExp(`^<p id="message" class="notice notice-${kind}" role="${role}">`), kind);
    assert.match(html, /<svg class="icon"[^>]*aria-hidden="true"/, kind);
    assert.match(html, /<span>Text<\/span><\/p>$/, kind);
  }
});
