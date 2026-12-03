import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseMarkdown } from '../../src/domain/markdown';
import { Markdown } from '../../src/ui/markdown';

test('Überschriften, Listen, Hervorhebungen, Links und Code werden erkannt.', () => {
  const html = renderToStaticMarkup(<Markdown source={[
    '# Netzwerk', '', 'Das ist **wichtig** und *kursiv* mit `code`.', '', '- Strom', '- Netz', '', '1. Erst', '2. Dann', '',
    '[LAN](https://example.org/lan) und [intern](/pages/3)', '', '```', 'a < b', '```',
  ].join('\n')} />);
  assert.match(html, /<h2>Netzwerk<\/h2>/);
  assert.match(html, /<strong>wichtig<\/strong> und <em>kursiv<\/em> mit <code>code<\/code>/);
  assert.match(html, /<ul><li>Strom<\/li><li>Netz<\/li><\/ul>/);
  assert.match(html, /<ol><li>Erst<\/li><li>Dann<\/li><\/ol>/);
  assert.match(html, /<a href="https:\/\/example.org\/lan" rel="noopener noreferrer">LAN<\/a>/);
  assert.match(html, /<a href="\/pages\/3"/);
  assert.match(html, /<pre><code>a &lt; b<\/code><\/pre>/);
});

test('Eingeschleustes HTML wird als Text ausgegeben, nie als Markup.', () => {
  const html = renderToStaticMarkup(<Markdown source={[
    '<script>alert(1)</script>', '', '<img src=x onerror=alert(1)>', '', '**<b onclick="x()">fett</b>**', '', '# <u>Titel</u>',
  ].join('\n')} />);
  assert.doesNotMatch(html, /<script|<img|<b |<u>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('Links mit gefährlichen oder unbekannten Schemata bleiben Text.', () => {
  for (const address of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x', 'JaVaScRiPt:alert(1)']) {
    const html = renderToStaticMarkup(<Markdown source={`[klick](${address})`} />);
    assert.doesNotMatch(html, /<a /, address);
  }
});

test('Unvollständige Auszeichnung bleibt wörtlich erhalten.', () => {
  const html = renderToStaticMarkup(<Markdown source="Preis **offen und `Code" />);
  assert.equal(html, '<div class="markdown"><p>Preis **offen und `Code</p></div>');
});

test('Zeilenumbrüche im Absatz bleiben erhalten.', () => {
  assert.match(renderToStaticMarkup(<Markdown source={'eins\nzwei'} />), /eins<br\/>zwei/);
});

test('Ein offener Codeblock ergibt trotzdem gültige Blöcke.', () => {
  assert.deepEqual(parseMarkdown('```\nabc'), [{ type: 'codeBlock', text: 'abc' }]);
});

test('Eine nackte Adresse wird zum Link, ohne Satzzeichen am Ende.', () => {
  const html = renderToStaticMarkup(<Markdown source={'Karte: https://pizza.lan/karte. Auch **(http://lan/a_(b))**\n\n- http://lan/c\n\n## http://lan/d'} />);
  assert.match(html, /Karte: <a href="https:\/\/pizza.lan\/karte" rel="noopener noreferrer">https:\/\/pizza.lan\/karte<\/a>\. /);
  assert.match(html, /<strong>\(<a href="http:\/\/lan\/a_\(b\)"[^>]*>http:\/\/lan\/a_\(b\)<\/a>\)<\/strong>/);
  assert.match(html, /<li><a href="http:\/\/lan\/c"/);
  assert.match(html, /<h3><a href="http:\/\/lan\/d"/);
});

test('In Code und Linktexten entsteht kein zusätzlicher Link.', () => {
  const code = renderToStaticMarkup(<Markdown source={'`http://lan/a`\n\n```\nhttp://lan/b\n```\n\njavascript:alert(1)'} />);
  assert.doesNotMatch(code, /<a /);
  const labelled = renderToStaticMarkup(<Markdown source="[**http://lan/label**](http://lan/ziel)" />);
  assert.equal(labelled.match(/<a /g)?.length, 1);
  assert.match(labelled, /<a href="http:\/\/lan\/ziel"/);
});
