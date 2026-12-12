import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundleSignals } from '../../src/domain/signal-bundling';

test('a burst becomes one signal at once and one at the end of the window', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let sent = 0;
  const signal = bundleSignals(() => { sent += 1; }, 500);
  for (let change = 0; change < 20; change++) signal();
  assert.equal(sent, 1);
  context.mock.timers.tick(499);
  assert.equal(sent, 1);
  context.mock.timers.tick(1);
  assert.equal(sent, 2);
  // Nothing followed the second one.
  context.mock.timers.tick(5_000);
  assert.equal(sent, 2);
});

test('a change during the window of a bundled signal is announced too', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let sent = 0;
  const signal = bundleSignals(() => { sent += 1; }, 500);
  signal();
  signal();
  context.mock.timers.tick(500);
  signal();
  assert.equal(sent, 2);
  context.mock.timers.tick(500);
  assert.equal(sent, 3);
  context.mock.timers.tick(500);
  signal();
  assert.equal(sent, 4);
});
