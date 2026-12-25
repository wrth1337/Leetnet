import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseMarkdown } from '../../src/domain/markdown';
import { Markdown } from '../../src/ui/markdown';

test('Headings, lists, emphasis, links and code are recognised.', () => {
  const html = renderToStaticMarkup(<Markdown source={[
    '# Netzwerk', '', 'Das ist **wichtig** und *kursiv* mit `code`.', '', '- Strom', '- Netz', '', '1. Erst', '2. Dann', '',
    '[LAN](https://example.org/lan) und [intern](/pages/3)', '', '```', 'a < b', '```',
  ].join('\n')} />);
  assert.match(html, /<h2>Netzwerk<\/h2>/);
  assert.match(html, /<strong>wichtig<\/strong> und <em>kursiv<\/em> mit <span class="code-inline"><code>code<\/code>/);
  assert.match(html, /<ul><li>Strom<\/li><li>Netz<\/li><\/ul>/);
  assert.match(html, /<ol><li>Erst<\/li><li>Dann<\/li><\/ol>/);
  assert.match(html, /<a href="https:\/\/example.org\/lan" rel="noopener noreferrer">LAN<\/a>/);
  assert.match(html, /<a href="\/pages\/3"/);
  assert.match(html, /<div class="code-block"><pre><code>a &lt; b<\/code><\/pre>/);
});

test('Injected HTML is output as text, never as markup.', () => {
  const html = renderToStaticMarkup(<Markdown source={[
    '<script>alert(1)</script>', '', '<img src=x onerror=alert(1)>', '', '**<b onclick="x()">fett</b>**', '', '# <u>Titel</u>',
  ].join('\n')} />);
  assert.doesNotMatch(html, /<script|<img|<b |<u>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('Links with dangerous or unknown schemes stay text.', () => {
  for (const address of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x', 'JaVaScRiPt:alert(1)']) {
    const html = renderToStaticMarkup(<Markdown source={`[klick](${address})`} />);
    assert.doesNotMatch(html, /<a /, address);
  }
});

test('Incomplete markup is kept literally.', () => {
  const html = renderToStaticMarkup(<Markdown source="Preis **offen und `Code" />);
  assert.equal(html, '<div class="markdown"><p>Preis **offen und `Code</p></div>');
});

test('Line breaks within a paragraph are kept.', () => {
  assert.match(renderToStaticMarkup(<Markdown source={'eins\nzwei'} />), /eins<br\/>zwei/);
});

test('An open code block still yields valid blocks.', () => {
  assert.deepEqual(parseMarkdown('```\nabc'), [{ type: 'codeBlock', text: 'abc' }]);
});

test('A bare address becomes a link, without punctuation at the end.', () => {
  const html = renderToStaticMarkup(<Markdown source={'Karte: https://pizza.lan/karte. Auch **(http://lan/a_(b))**\n\n- http://lan/c\n\n## http://lan/d'} />);
  assert.match(html, /Karte: <a href="https:\/\/pizza.lan\/karte" rel="noopener noreferrer">https:\/\/pizza.lan\/karte<\/a>\. /);
  assert.match(html, /<strong>\(<a href="http:\/\/lan\/a_\(b\)"[^>]*>http:\/\/lan\/a_\(b\)<\/a>\)<\/strong>/);
  assert.match(html, /<li><a href="http:\/\/lan\/c"/);
  assert.match(html, /<h3><a href="http:\/\/lan\/d"/);
});

test('No additional link arises in code and link texts.', () => {
  const code = renderToStaticMarkup(<Markdown source={'`http://lan/a`\n\n```\nhttp://lan/b\n```\n\njavascript:alert(1)'} />);
  assert.doesNotMatch(code, /<a /);
  const labelled = renderToStaticMarkup(<Markdown source="[**http://lan/label**](http://lan/ziel)" />);
  assert.equal(labelled.match(/<a /g)?.length, 1);
  assert.match(labelled, /<a href="http:\/\/lan\/ziel"/);
});

test('Only a reference to an image of the page makes an image, with its size and caption.', () => {
  const images = [{ id: '7', width: 800, height: 400 }];
  const render = (source: string, plain = false) => renderToStaticMarkup(<Markdown source={source} images={images} plain={plain} />);
  assert.deepEqual(parseMarkdown('![Plan](image:7 "Von oben"){small}'), [{
    type: 'paragraph', children: [{ type: 'image', id: '7', alternative: 'Plan', caption: 'Von oben', size: 'small' }],
  }]);
  // On the projector an image does not open, so this needs no language provider around the large view.
  for (const foreign of ['![x](https://example.com/a.png)', '![x](/pages/images/7)', '![x](//example.com/a.png)', '![x](image:7x)']) {
    assert.doesNotMatch(render(foreign, true), /<img/, foreign);
  }
});
