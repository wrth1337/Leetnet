import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitCommentCode } from '../../src/domain/comment-code';

test('Backticks within a line and fenced blocks are code, everything else stays text.', () => {
  assert.deepEqual(splitCommentCode('IP `10.0.0.5`, dann:\n```\nconnect lan\n```\nViel Spaß'), [
    { type: 'text', text: 'IP ' },
    { type: 'code', text: '10.0.0.5' },
    { type: 'text', text: ', dann:' },
    { type: 'codeBlock', text: 'connect lan' },
    { type: 'text', text: 'Viel Spaß' },
  ]);
});

test('Incomplete or empty backticks stay literal, an unclosed block runs to the end.', () => {
  for (const body of ['ein ` allein', '``', 'a `\nb` c', 'zwei\n\nAbsätze']) {
    assert.deepEqual(splitCommentCode(body), [{ type: 'text', text: body }], body);
  }
  assert.deepEqual(splitCommentCode('``x`'), [{ type: 'text', text: '`' }, { type: 'code', text: 'x' }]);
  assert.deepEqual(splitCommentCode('```\nabc'), [{ type: 'codeBlock', text: 'abc' }]);
});
