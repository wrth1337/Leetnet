import assert from 'node:assert/strict';
import { test } from 'node:test';
import { excerptLength, excerptOf } from '../../src/domain/excerpt';

test('A long text is cut between two words and ends with "…".', () => {
  assert.equal(excerptOf('Bitte rechnet passend ab.', 18), 'Bitte rechnet…');
  // The limit falls exactly after a word, which therefore stays.
  assert.equal(excerptOf('Bitte rechnet passend ab.', 13), 'Bitte rechnet…');
  // No punctuation or dash is left in front of the ellipsis.
  assert.equal(excerptOf('Kabel, Strom – und Netz.', 16), 'Kabel, Strom…');

  const long = excerptOf('Steckdose '.repeat(40));
  assert.equal(long, `${'Steckdose '.repeat(20).trim()}…`);
  assert.ok(Array.from(long).length <= excerptLength + 1);
});

test('A short text stays complete and without "…".', () => {
  assert.equal(excerptOf('Bitte sauber halten.'), 'Bitte sauber halten.');
  assert.equal(excerptOf('x'.repeat(excerptLength)), 'x'.repeat(excerptLength));
});

test('Markdown becomes plain text: headings, lists, emphasis, links, code and line breaks.', () => {
  const source = [
    '## Netzwerk', '', 'Jeder Platz hat **einen** *Gigabit*-Port.\nSiehe [Plan](/pages/3).', '',
    '- Strom', '- `eth0`', '', '```', 'ping  lan', '```',
  ].join('\n');
  assert.equal(excerptOf(source), 'Netzwerk Jeder Platz hat einen Gigabit-Port. Siehe Plan. Strom eth0 ping lan');
});

test('Truncating leaves no half Markdown syntax behind.', () => {
  assert.equal(excerptOf('Zahlung **nur bar an der Theke** bitte.', 17), 'Zahlung nur bar…');
  assert.equal(excerptOf('Mehr in der [Küche am Eingang](https://example.org/kueche) heute.', 19), 'Mehr in der Küche…');
  // A bare address is one word: it stays whole or is left out.
  assert.equal(excerptOf('Karte unter https://example.org/pizza/karte ansehen.', 25), 'Karte unter…');
  // Syntax the author left open is plain text, as on the page itself.
  assert.equal(excerptOf('Preis **offen'), 'Preis **offen');
});

test('A word longer than the excerpt is cut by characters; an emoji counts as one.', () => {
  assert.equal(excerptOf('Donaudampfschifffahrt', 5), 'Donau…');
  assert.equal(excerptOf('🍕🍕🍕🍕', 3), '🍕🍕🍕…');
  assert.equal(excerptOf('🍕🍕🍕', 3), '🍕🍕🍕');
});
