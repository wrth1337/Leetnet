import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CodeBlock } from '../../src/ui/components/copyable-code';
import { renderInDom } from '../fixtures/dom';

test('Without the clipboard API (plain http) the code is copied through a selection.', async (t) => {
  assert.equal((globalThis.navigator as Partial<Navigator> | undefined)?.clipboard, undefined);
  const view = await renderInDom(t, <CodeBlock text={'connect 10.0.0.5\npassword lan'} />);
  const copied: string[] = [];
  view.document.execCommand = (command: string) => {
    const field = view.document.querySelector('textarea')!;
    copied.push(`${command}: ${field.value.slice(field.selectionStart, field.selectionEnd)}`);
    return true;
  };
  await view.click(view.document.querySelector('button')!);
  assert.deepEqual(copied, ['copy: connect 10.0.0.5\npassword lan']);
  assert.equal(view.document.querySelector('[role="status"]')!.textContent, 'Kopiert');
  assert.equal(view.document.querySelector('textarea'), null);
});
