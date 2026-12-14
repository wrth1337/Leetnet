import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitLinks } from '../../src/domain/links';

const links = (text: string) => splitLinks(text).flatMap((segment) => segment.href ?? []);

test('Text and addresses alternate; put together they give the text again.', () => {
  const text = 'Menü: https://pizza.lan/karte?id=2. Plan http://lan.local/a?b=1, danke';
  assert.deepEqual(splitLinks(text), [
    { text: 'Menü: ' }, { text: 'https://pizza.lan/karte?id=2', href: 'https://pizza.lan/karte?id=2' },
    { text: '. Plan ' }, { text: 'http://lan.local/a?b=1', href: 'http://lan.local/a?b=1' }, { text: ', danke' },
  ]);
  assert.deepEqual(splitLinks(''), []);
});

test('Punctuation at the end is not part of the address, characters in the middle are.', () => {
  for (const ending of ['.', ',', ';', ':', '!', '?', '…', '?!', '...']) {
    assert.deepEqual(links(`Siehe http://lan/a${ending}`), ['http://lan/a'], ending);
  }
  assert.deepEqual(links('http://lan/a.b,c?d=e:f!g'), ['http://lan/a.b,c?d=e:f!g']);
});

test('A closing bracket stays only if the address opened it.', () => {
  assert.deepEqual(links('(http://lan/a)'), ['http://lan/a']);
  assert.deepEqual(links('(https://example.org/x_(y)).'), ['https://example.org/x_(y)']);
  assert.deepEqual(links('[siehe http://lan/a] {http://lan/b}.'), ['http://lan/a', 'http://lan/b']);
  assert.deepEqual(links('(Details: http://lan/a.)'), ['http://lan/a']);
  assert.deepEqual(links('http://[::1]/status'), ['http://[::1]/status']);
  assert.deepEqual(links('http://[::1]'), ['http://[::1]']);
});

test('Quotation marks around the address stay text.', () => {
  for (const [open, close] of [['"', '"'], ["'", "'"], ['„', '“'], ['“', '”'], ['‚', '‘'], ['»', '«'], ['«', '»'], ['›', '‹'], ['<', '>']]) {
    assert.deepEqual(links(`${open}http://lan/a${close}.`), ['http://lan/a'], `${open}${close}`);
  }
});

test('Umlauts in address and host name are kept.', () => {
  assert.deepEqual(links('Über https://de.wikipedia.org/wiki/Überlingen, schön'), ['https://de.wikipedia.org/wiki/Überlingen']);
  assert.deepEqual(links('http://küche.lan/grüße.'), ['http://küche.lan/grüße']);
});

test('Only http and https become links.', () => {
  for (const plain of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'ftp://lan/x', 'www.lan', '//evil.example',
    'http://', 'https://).', '<b>fett</b>',
  ]) {
    assert.deepEqual(splitLinks(plain), [{ text: plain }], plain);
  }
  assert.deepEqual(links('HTTP://LAN/A'), ['HTTP://LAN/A']);
});
