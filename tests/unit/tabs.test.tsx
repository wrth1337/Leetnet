import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useState } from 'react';
import { Tabs } from '../../src/ui/components/tabs';
import { renderInDom } from '../fixtures/dom';

function Example() {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
  return <Tabs label="Ansicht" value={value} onChange={setValue}
    tabs={[{ value: 'a', label: 'Eins', content: 'eins' }, { value: 'b', label: 'Zwei', content: 'zwei' }, { value: 'c', label: 'Drei', content: 'drei' }]} />;
}

test('Tabs show one panel, keep one tab in the tab order and wrap around with the arrow keys.', async (t) => {
  const dom = await renderInDom(t, <Example />);
  const tabs = () => [...dom.document.querySelectorAll<HTMLElement>('[role="tab"]')];
  const state = () => ({
    selected: tabs().map((tab) => tab.getAttribute('aria-selected') === 'true'),
    tabIndex: tabs().map((tab) => tab.tabIndex),
    shown: [...dom.document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].filter((panel) => !panel.hidden).map((panel) => panel.textContent),
  });
  assert.deepEqual(state(), { selected: [true, false, false], tabIndex: [0, -1, -1], shown: ['eins'] });

  await dom.key(tabs()[0]!, 'ArrowLeft');
  assert.deepEqual(state(), { selected: [false, false, true], tabIndex: [-1, -1, 0], shown: ['drei'] });
  assert.equal(dom.document.activeElement, tabs()[2]);
  await dom.key(tabs()[2]!, 'ArrowRight');
  assert.deepEqual(state().shown, ['eins']);
  await dom.key(tabs()[0]!, 'End');
  assert.deepEqual(state().shown, ['drei']);
});
