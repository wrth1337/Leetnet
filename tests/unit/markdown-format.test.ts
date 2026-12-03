import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFormat } from '../../src/domain/markdown-format';

test('Fett umschließt die Auswahl und lässt sie markiert.', () => {
  const edit = applyFormat('ein Wort hier', 4, 8, 'bold');
  assert.equal(edit.text, 'ein **Wort** hier');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'Wort');
});

test('Ohne Auswahl wird ein Platzhalter eingefügt.', () => {
  const edit = applyFormat('', 0, 0, 'italic');
  assert.equal(edit.text, '*Text*');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'Text');
});

test('Ein Link markiert die Adresse zum Überschreiben.', () => {
  const edit = applyFormat('Hilfe', 0, 5, 'link');
  assert.equal(edit.text, '[Hilfe](https://)');
  assert.equal(edit.text.slice(edit.selectionStart, edit.selectionEnd), 'https://');
});

test('Liste und Überschrift wirken auf alle berührten Zeilen, ohne ein Präfix zu verdoppeln.', () => {
  const text = 'eins\n- zwei\ndrei\nvier';
  const edit = applyFormat(text, 2, 14, 'list');
  assert.equal(edit.text, '- eins\n- zwei\n- drei\nvier');
  assert.equal(applyFormat('Titel', 5, 5, 'heading').text, '## Titel');
});
