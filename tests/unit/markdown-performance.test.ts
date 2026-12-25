import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maximumBodyLength } from '../../src/domain/content-input';
import { excerptOf } from '../../src/domain/excerpt';
import { splitLinks } from '../../src/domain/links';
import { parseMarkdown } from '../../src/domain/markdown';

// Far above what a linear parser needs, far below the 0.6 s of the quadratic one.
const limitMs = 150;

const fill = (unit: string, head = '', tail = '') =>
  head + unit.repeat(Math.floor((maximumBodyLength - head.length - tail.length) / unit.length)) + tail;

const inputs: [string, string][] = [
  ['open brackets', fill('[')],
  ['open brackets with one closing at the end', fill('[', '', '](x y)')],
  ['unfinished link labels', fill('[a](')],
  ['unfinished link targets', fill('x', '[a](')],
  ['brackets before one long target', fill('x', `${'['.repeat(10_000)}](`, ')')],
  ['unfinished image captions', fill('![a](image:1 "')],
  ['unfinished images', fill('![')],
  ['stars', fill('*')],
  ['open emphasis', fill('*a ')],
  ['open strong', fill('** a ')],
  ['backticks', fill('`')],
  ['heading with a run of spaces', fill(' ', '# a', 'b')],
  ['list item with a run of spaces before a line separator', `-${' '.repeat(10_000)}${'x'.repeat(9_000)}\u2028y`],
  ['numbered item with a run of spaces before a line separator', `1.${' '.repeat(10_000)}${'x'.repeat(9_000)}\u2028y`],
  ['address with closing brackets', fill(')', 'http://lan/')],
  ['address with punctuation', fill('.', 'http://lan/', 'a')],
  ['many short blocks without text', fill('```\n```\n')],
];

function assertFast(name: string, run: () => unknown): void {
  const started = performance.now();
  run();
  const duration = performance.now() - started;
  assert.ok(duration < limitMs, `${name}: ${Math.round(duration)} ms`);
}

test('Even pathological texts of full length are read quickly.', () => {
  for (const [name, source] of inputs) {
    assert.ok(source.length <= maximumBodyLength, name);
    assertFast(`parseMarkdown, ${name}`, () => parseMarkdown(source));
    assertFast(`excerptOf, ${name}`, () => excerptOf(source));
    // Chat messages and comments use the link rule without Markdown.
    assertFast(`splitLinks, ${name}`, () => splitLinks(source));
  }
});

test('Headings lose the spaces at the edges, even if they consist only of them.', () => {
  const headingOf = (source: string) => parseMarkdown(source)[0];
  assert.deepEqual(headingOf('##  \t Netz  '), { type: 'heading', level: 2, children: [{ type: 'text', text: 'Netz' }] });
  assert.deepEqual(headingOf('#   '), { type: 'heading', level: 1, children: [{ type: 'text', text: ' ' }] });
  assert.deepEqual(headingOf('# '), { type: 'paragraph', children: [{ type: 'text', text: '#' }] });
});
