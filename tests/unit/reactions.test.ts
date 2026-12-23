import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isReactionEmoji, reactionEmojis } from '../../src/domain/reactions';

test('Only the six emojis of the bar are reactions, spelled exactly like that.', () => {
  assert.equal(reactionEmojis.length, 6);
  for (const emoji of reactionEmojis) assert.equal(isReactionEmoji(emoji), true);
  // The heart without its variation selector is a different string.
  assert.equal(isReactionEmoji('❤'), false);
  assert.equal(isReactionEmoji('\u{1F4A9}'), false);
  assert.equal(isReactionEmoji(['\u{1F44D}']), false);
  assert.equal(isReactionEmoji(undefined), false);
});
