import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createPresence, type PresenceChange } from '../../src/domain/presence';

function setUp(context: TestContext) {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const batches: PresenceChange[] = [];
  const presence = createPresence({ graceMs: 5_000, bundleMs: 2_000, publish: (change) => batches.push(change) });
  return { presence, batches };
}

test('An account counts as online only after the wait, and as offline only after it again.', (context) => {
  const { presence, batches } = setUp(context);
  presence.connect('1', true);
  context.mock.timers.tick(4_999);
  assert.deepEqual(presence.online(), []);
  context.mock.timers.tick(1);
  assert.deepEqual(presence.online(), ['1']);
  assert.deepEqual(batches, [{ online: ['1'], offline: [] }]);

  presence.disconnect('1');
  context.mock.timers.tick(4_999);
  assert.deepEqual(presence.online(), ['1']);
  context.mock.timers.tick(1);
  assert.deepEqual(presence.online(), []);
  assert.deepEqual(batches.at(-1), { online: [], offline: ['1'] });
});

test('Reloading within the wait announces nothing, neither for an online nor for an offline account.', (context) => {
  const { presence, batches } = setUp(context);
  presence.connect('1', true);
  context.mock.timers.tick(5_000);
  batches.length = 0;
  // A reload: the old connection closes, the new one opens a moment later.
  presence.disconnect('1');
  context.mock.timers.tick(800);
  presence.connect('1', true);
  context.mock.timers.tick(60_000);
  assert.deepEqual(batches, []);
  assert.deepEqual(presence.online(), ['1']);
  // Coming and going within the wait of an account that was not online.
  presence.connect('2', true);
  context.mock.timers.tick(1_000);
  presence.disconnect('2');
  context.mock.timers.tick(60_000);
  assert.deepEqual(batches, []);
  assert.deepEqual(presence.online(), ['1']);
});

test('Tabs and devices are added up: the account stays online until its last connection closes.', (context) => {
  const { presence } = setUp(context);
  presence.connect('1', true);
  presence.connect('1', true);
  context.mock.timers.tick(5_000);
  presence.disconnect('1');
  context.mock.timers.tick(60_000);
  assert.deepEqual(presence.online(), ['1']);
  presence.disconnect('1');
  context.mock.timers.tick(5_000);
  assert.deepEqual(presence.online(), []);
});

test('Changes in a burst leave as one event per window, the first one without delay.', (context) => {
  const { presence, batches } = setUp(context);
  presence.connect('1', true);
  context.mock.timers.tick(1_000);
  for (const id of ['2', '3', '4', '5']) presence.connect(id, true);
  context.mock.timers.tick(4_000);
  // Account 1 is announced at once, the others turn visible 1 s later, inside the window of that announcement.
  assert.deepEqual(batches, [{ online: ['1'], offline: [] }]);
  context.mock.timers.tick(1_000);
  assert.equal(batches.length, 1);
  context.mock.timers.tick(1_000);
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[1]!.online.sort(), ['2', '3', '4', '5']);
  context.mock.timers.tick(60_000);
  assert.equal(batches.length, 2);
});

test('A wave of 150 accounts connecting at the same moment causes two events at most.', (context) => {
  const { presence, batches } = setUp(context);
  for (let id = 1; id <= 150; id++) presence.connect(String(id), true);
  context.mock.timers.tick(5_000);
  context.mock.timers.tick(10_000);
  assert.equal(presence.online().length, 150);
  assert.equal(batches.length, 2);
  assert.equal(batches.reduce((sum, batch) => sum + batch.online.length, 0), 150);
});

test('A hidden account never appears, and hiding or showing it follows the same wait.', (context) => {
  const { presence, batches } = setUp(context);
  presence.connect('1', false);
  context.mock.timers.tick(60_000);
  assert.deepEqual(presence.online(), []);
  assert.deepEqual(batches, []);

  presence.setVisible('1', true);
  context.mock.timers.tick(5_000);
  assert.deepEqual(presence.online(), ['1']);

  presence.setVisible('1', false);
  assert.deepEqual(presence.online(), ['1']);
  context.mock.timers.tick(5_000);
  assert.deepEqual(presence.online(), []);
  assert.deepEqual(batches.at(-1), { online: [], offline: ['1'] });
});

test('The choice of an account without connections does not linger: its next connection brings its own.', (context) => {
  const { presence } = setUp(context);
  presence.connect('1', false);
  presence.disconnect('1');
  presence.connect('1', true);
  context.mock.timers.tick(5_000);
  assert.deepEqual(presence.online(), ['1']);
});

test('Disconnecting more often than connecting does not count below zero.', (context) => {
  const { presence } = setUp(context);
  presence.disconnect('1');
  presence.connect('1', true);
  context.mock.timers.tick(5_000);
  assert.deepEqual(presence.online(), ['1']);
});
