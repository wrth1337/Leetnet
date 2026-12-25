// A small Markdown subset for pages and announcements: headings, lists, links, bold, italic and code.
// The parser produces a plain tree; it never emits HTML, so text from users cannot inject markup.
// Constructs that are incomplete or unsafe (an unclosed `**`, a `javascript:` link) stay literal text.
// Bare http(s) addresses in text become links, by the same rule as in chat messages and comments.
// `![alternative](image:42 "caption"){medium}` is an image of a page. No other address makes an image.
import { splitLinks } from './links';
import type { PageImageSize } from './page-images';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'lineBreak' }
  | { type: 'strong' | 'emphasis'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'image'; id: string; alternative: string; caption: string | null; size: PageImageSize }
  | { type: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'codeBlock'; text: string };

const safeLink = /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|\/(?!\/)[^\s]*)$/i;

function isSafeLink(href: string): boolean {
  return safeLink.test(href);
}

// No two neighbouring parts may match the same characters, as for the patterns below.
const image = /!\[([^[\]\n]*)\]\(image:([1-9]\d{0,17})(?: +"([^"\n]*)")?\)(?:\{(small|medium)\})?/y;

const fence = /^```/;
// Every pattern here and below must stay linear: bodies are long and parsed on each read.
// No two neighbouring parts of a pattern may match the same spaces, or a failed match backtracks over them.
const heading = /^(#{1,6})[ \t](.+)$/;
const bullet = /^[-*+][ \t]+(?![ \t])(.*)$/;
const numbered = /^\d{1,9}[.)][ \t]+(?![ \t])(.*)$/;

const isBlank = (character: string | undefined) => character === ' ' || character === '\t';

// The text of a heading without the spaces around it. Of a heading that is only spaces, the last one stays.
function headingText(rest: string): string {
  let start = 0;
  let end = rest.length;
  while (start < end - 1 && isBlank(rest[start])) start += 1;
  while (end > start + 1 && isBlank(rest[end - 1])) end -= 1;
  return rest.slice(start, end);
}

function startsBlock(line: string): boolean {
  return fence.test(line) || heading.test(line) || bullet.test(line) || numbered.test(line);
}

export function parseMarkdown(source: string): Block[] {
  return Array.from(parseBlocks(source));
}

// The blocks one by one, so a caller that needs only the beginning can stop early.
export function* parseBlocks(source: string): Generator<Block> {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]!;
    if (line.trim() === '') { index += 1; continue; }

    if (fence.test(line)) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !fence.test(lines[index]!)) { code.push(lines[index]!); index += 1; }
      index += 1; // closing fence; an unclosed fence runs to the end
      yield { type: 'codeBlock', text: code.join('\n') };
      continue;
    }

    const headingMatch = heading.exec(line);
    if (headingMatch) {
      yield { type: 'heading', level: headingMatch[1]!.length as 1 | 2 | 3 | 4 | 5 | 6, children: parseInline(headingText(headingMatch[2]!)) };
      index += 1;
      continue;
    }

    const ordered = numbered.test(line);
    if (ordered || bullet.test(line)) {
      const marker = ordered ? numbered : bullet;
      const items: string[] = [];
      while (index < lines.length) {
        const match = marker.exec(lines[index]!);
        if (match) { items.push(match[1]!); index += 1; continue; }
        // An indented line continues the previous item.
        if (/^[ \t]+\S/.test(lines[index]!)) { items[items.length - 1] += ` ${lines[index]!.trim()}`; index += 1; continue; }
        break;
      }
      yield { type: 'list', ordered, items: items.map((item) => parseInline(item)) };
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index]!.trim() !== '' && (paragraph.length === 0 || !startsBlock(lines[index]!))) {
      paragraph.push(lines[index]!.trim());
      index += 1;
    }
    yield { type: 'paragraph', children: parseInline(paragraph.join('\n')) };
  }
}

// Finds the first match at or after `from`, or the end of the text. `from` must never decrease between calls,
// so all calls together read the text only once.
function finder(text: string, pattern: RegExp): (from: number) => number {
  let found = -1;
  return (from) => {
    if (found < from) {
      pattern.lastIndex = from;
      found = pattern.exec(text)?.index ?? text.length;
    }
    return found;
  };
}

// A line break inside a paragraph stays a line break, so pages typed as plain text keep their shape.
function parseInline(text: string, autolink = true): Inline[] {
  const result: Inline[] = [];
  let literal = '';
  const flush = () => {
    if (!literal) return;
    for (const segment of autolink ? splitLinks(literal) : [{ text: literal, href: undefined }]) {
      result.push(segment.href
        ? { type: 'link', href: segment.href, children: [{ type: 'text', text: segment.text }] }
        : { type: 'text', text: segment.text });
    }
    literal = '';
  };
  const labelEnd = finder(text, /[\]\n]/g);
  const targetEnd = finder(text, /[)\s]/g);
  // `[label](target)` starting at `start`: the label ends at the first `]`, the target at the first `)`.
  const linkAt = (start: number) => {
    const close = labelEnd(start + 1);
    if (close === start + 1 || text[close] !== ']' || text[close + 1] !== '(') return null;
    const end = targetEnd(close + 2);
    if (end === close + 2 || text[end] !== ')') return null;
    return { label: text.slice(start + 1, close), href: text.slice(close + 2, end), next: end + 1 };
  };
  let index = 0;

  while (index < text.length) {
    const character = text[index]!;

    if (character === '\n') { flush(); result.push({ type: 'lineBreak' }); index += 1; continue; }

    if (character === '`') {
      const end = text.indexOf('`', index + 1);
      if (end > index + 1) { flush(); result.push({ type: 'code', text: text.slice(index + 1, end) }); index = end + 1; continue; }
    }

    if (character === '*') {
      const strong = text.startsWith('**', index);
      const marker = strong ? '**' : '*';
      const end = text.indexOf(marker, index + marker.length);
      const content = end > 0 ? text.slice(index + marker.length, end) : '';
      if (content.trim() !== '' && content === content.trim()) {
        flush();
        result.push({ type: strong ? 'strong' : 'emphasis', children: parseInline(content, autolink) });
        index = end + marker.length;
        continue;
      }
    }

    if (character === '!') {
      image.lastIndex = index;
      const match = image.exec(text);
      if (match) {
        flush();
        const [whole, alternative, id, caption, size] = match;
        result.push({ type: 'image', id: id!, alternative: alternative!, caption: caption || null, size: (size as PageImageSize | undefined) ?? 'full' });
        index += whole.length;
        continue;
      }
    }

    if (character === '[') {
      const link = linkAt(index);
      if (link && isSafeLink(link.href)) {
        flush();
        // The label never contains a second link.
        result.push({ type: 'link', href: link.href, children: parseInline(link.label, false) });
        index = link.next;
        continue;
      }
    }

    literal += character;
    index += 1;
  }
  flush();
  return result;
}
