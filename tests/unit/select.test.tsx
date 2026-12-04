import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useState } from 'react';
import { Select } from '../../src/ui/components/select';
import { renderInDom } from '../fixtures/dom';

const options = [{ value: 'none', label: 'Kein Zugriff' }, { value: 'read', label: 'Lesen' }, { value: 'write', label: 'Schreiben' }];

function Example({ changes }: { changes: string[] }) {
  const [value, setValue] = useState('read');
  return (
    <form>
      <Select id="role" name="role" label="Zugriff" options={options} value={value}
        onChange={(next) => { changes.push(next); setValue(next); }} />
    </form>
  );
}

test('The select is operated with the keyboard and submits its value with the form.', async (t) => {
  const changes: string[] = [];
  const dom = await renderInDom(t, <Example changes={changes} />);
  const button = dom.document.querySelector('[role="combobox"]')!;
  const list = dom.document.querySelector<HTMLElement>('[role="listbox"]')!;
  const field = () => dom.document.querySelector<HTMLInputElement>('input[name="role"]')!.value;
  assert.equal(list.hidden, true);
  assert.equal(field(), 'read');

  // Opens on the current option; the arrow keys stop at the ends.
  await dom.key(button, 'ArrowDown');
  assert.equal(list.hidden, false);
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  await dom.key(button, 'ArrowDown');
  await dom.key(button, 'ArrowDown');
  assert.equal(list.querySelector('[data-active]')!.textContent, 'Schreiben');
  await dom.key(button, 'Enter');
  assert.equal(list.hidden, true);
  assert.equal(field(), 'write');
  assert.equal(button.textContent, 'Schreiben');

  // Typing the first letters moves to the option; Escape closes without choosing it.
  await dom.key(button, 'k');
  assert.equal(list.querySelector('[data-active]')!.textContent, 'Kein Zugriff');
  await dom.key(button, 'Escape');
  assert.equal(list.hidden, true);
  assert.equal(field(), 'write');
  assert.deepEqual(changes, ['write']);
});
