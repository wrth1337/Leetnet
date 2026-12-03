import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitLinks } from '../../src/domain/links';

const links = (text: string) => splitLinks(text).flatMap((segment) => segment.href ?? []);

test('Text und Adressen wechseln sich ab; zusammengesetzt ergeben sie wieder den Text.', () => {
  const text = 'Menü: https://pizza.lan/karte?id=2. Plan http://lan.local/a?b=1, danke';
  assert.deepEqual(splitLinks(text), [
    { text: 'Menü: ' }, { text: 'https://pizza.lan/karte?id=2', href: 'https://pizza.lan/karte?id=2' },
    { text: '. Plan ' }, { text: 'http://lan.local/a?b=1', href: 'http://lan.local/a?b=1' }, { text: ', danke' },
  ]);
  assert.deepEqual(splitLinks(''), []);
});

test('Satzzeichen am Ende gehören nicht zur Adresse, Zeichen mittendrin schon.', () => {
  for (const ending of ['.', ',', ';', ':', '!', '?', '…', '?!', '...']) {
    assert.deepEqual(links(`Siehe http://lan/a${ending}`), ['http://lan/a'], ending);
  }
  assert.deepEqual(links('http://lan/a.b,c?d=e:f!g'), ['http://lan/a.b,c?d=e:f!g']);
});

test('Eine schließende Klammer bleibt nur, wenn die Adresse sie geöffnet hat.', () => {
  assert.deepEqual(links('(http://lan/a)'), ['http://lan/a']);
  assert.deepEqual(links('(https://example.org/x_(y)).'), ['https://example.org/x_(y)']);
  assert.deepEqual(links('[siehe http://lan/a] {http://lan/b}.'), ['http://lan/a', 'http://lan/b']);
  assert.deepEqual(links('(Details: http://lan/a.)'), ['http://lan/a']);
  assert.deepEqual(links('http://[::1]/status'), ['http://[::1]/status']);
  assert.deepEqual(links('http://[::1]'), ['http://[::1]']);
});

test('Anführungszeichen um die Adresse bleiben Text.', () => {
  for (const [open, close] of [['"', '"'], ["'", "'"], ['„', '“'], ['“', '”'], ['‚', '‘'], ['»', '«'], ['«', '»'], ['›', '‹'], ['<', '>']]) {
    assert.deepEqual(links(`${open}http://lan/a${close}.`), ['http://lan/a'], `${open}${close}`);
  }
});

test('Umlaute in Adresse und Rechnername bleiben erhalten.', () => {
  assert.deepEqual(links('Über https://de.wikipedia.org/wiki/Überlingen, schön'), ['https://de.wikipedia.org/wiki/Überlingen']);
  assert.deepEqual(links('http://küche.lan/grüße.'), ['http://küche.lan/grüße']);
});

test('Nur http und https werden zu Links.', () => {
  for (const plain of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'ftp://lan/x', 'www.lan', '//evil.example',
    'http://', 'https://).', '<b>fett</b>',
  ]) {
    assert.deepEqual(splitLinks(plain), [{ text: plain }], plain);
  }
  assert.deepEqual(links('HTTP://LAN/A'), ['HTTP://LAN/A']);
});
