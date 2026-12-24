import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFormat, blockPadding } from '../../src/domain/markdown-format';

test('Bold wraps the selection and keeps it selected.', () => {
  const edit = applyFormat('ein Wort hier', 4, 8, 'bold');
  assert.equal(edit.text, 'ein **Wort** hier');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'Wort');
});

test('Without a selection a placeholder is inserted.', () => {
  const edit = applyFormat('', 0, 0, 'italic');
  assert.equal(edit.text, '*Text*');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'Text');
});

test('A link selects the address for overwriting.', () => {
  const edit = applyFormat('Hilfe', 0, 5, 'link');
  assert.equal(edit.text, '[Hilfe](https://)');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'https://');
});

test('List and heading affect all touched lines without doubling a prefix.', () => {
  const text = 'eins\n- zwei\ndrei\nvier';
  const edit = applyFormat(text, 2, 14, 'list');
  assert.equal(edit.text, '- eins\n- zwei\n- drei\nvier');
  assert.equal(applyFormat('Titel', 5, 5, 'heading').text, '## Titel');
});

test('A block gets an empty line to the text around it, without adding one that is there', () => {
  assert.deepEqual(blockPadding('', 0, 0), { before: '', after: '' });
  assert.deepEqual(blockPadding('VorNach', 3, 3), { before: '\n\n', after: '\n\n' });
  assert.deepEqual(blockPadding('Vor\n\nNach', 4, 4), { before: '\n', after: '\n' });
  assert.deepEqual(blockPadding('Vor\n\n\n\nNach', 5, 5), { before: '', after: '' });
});
