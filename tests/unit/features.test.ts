import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enabledFeatures, features, isFeatureKey, isPartActive, partsLostBy } from '../../src/domain/features';

const allBut = (...off: string[]) => enabledFeatures(off);
const lost = (feature: Parameters<typeof partsLostBy>[0], ...off: string[]) => partsLostBy(feature, allBut(...off)).map(({ key }) => key);

test('Everything is on unless it was switched off; keys that no longer exist are ignored.', () => {
  assert.deepEqual([...enabledFeatures([])], features.map(({ key }) => key));
  assert.deepEqual([...enabledFeatures(['schedule', 'teamspeak'])], ['chat', 'files', 'announcements', 'tournaments', 'pages', 'presence', 'mentions', 'reactions', 'polls', 'screen']);
  assert.equal(isFeatureKey('schedule'), true);
  assert.equal(isFeatureKey('profiles'), false);
  assert.equal(isFeatureKey(undefined), false);
});

test('A part that connects two areas needs both; the bell needs one of the areas that notify.', () => {
  assert.equal(isPartActive('tournament-times', allBut()), true);
  assert.equal(isPartActive('tournament-times', allBut('tournaments')), false);
  assert.equal(isPartActive('file-cards', allBut('chat')), false);
  assert.equal(isPartActive('notifications', allBut('chat', 'announcements')), true);
  assert.equal(isPartActive('notifications', allBut('chat', 'announcements', 'tournaments')), false);
});

test('Switching an area off names exactly the parts that disappear with it.', () => {
  assert.deepEqual(lost('tournaments'), ['tournament-times']);
  assert.deepEqual(lost('tournaments', 'chat', 'announcements'), ['tournament-times', 'notifications']);
  assert.deepEqual(lost('chat'), ['file-cards']);
  // Already gone because tournaments are off.
  assert.deepEqual(lost('schedule', 'tournaments'), []);
  assert.deepEqual(lost('pages'), []);
});
