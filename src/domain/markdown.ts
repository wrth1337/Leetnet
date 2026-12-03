// A small Markdown subset for pages and announcements: headings, lists, links, bold, italic and code.
// The parser produces a plain tree; it never emits HTML, so text from users cannot inject markup.
// Constructs that are incomplete or unsafe (an unclosed `**`, a `javascript:` link) stay literal text.
// Bare http(s) addresses in text become links, by the same rule as in chat messages and comments.
import { splitLinks } from './links';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'lineBreak' }
  | { type: 'strong' | 'emphasis'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'codeBlock'; text: string };

const safeLink = /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|\/(?!\/)[^\s]*)$/i;

export function isSafeLink(href: string): boolean {
  return safeLink.test(href);
}

const fence = /^```/;
const heading = /^(#{1,6})[ \t]+(.+?)[ \t]*$/;
const bullet = /^[-*+][ \t]+(.*)$/;
const numbered = /^\d{1,9}[.)][ \t]+(.*)$/;

function startsBlock(line: string): boolean {
  return fence.test(line) || heading.test(line) || bullet.test(line) || numbered.test(line);
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]!;
    if (line.trim() === '') { index += 1; continue; }

    if (fence.test(line)) {
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !fence.test(lines[index]!)) { code.push(lines[index]!); index += 1; }
      index += 1; // closing fence; an unclosed fence runs to the end
      blocks.push({ type: 'codeBlock', text: code.join('\n') });
      continue;
    }

    const headingMatch = heading.exec(line);
    if (headingMatch) {
      blocks.push({ type: 'heading', level: headingMatch[1]!.length as 1 | 2 | 3 | 4 | 5 | 6, children: parseInline(headingMatch[2]!) });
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
      blocks.push({ type: 'list', ordered, items: items.map((item) => parseInline(item)) });
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index]!.trim() !== '' && (paragraph.length === 0 || !startsBlock(lines[index]!))) {
      paragraph.push(lines[index]!.trim());
      index += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInline(paragraph.join('\n')) });
  }
  return blocks;
}

// A line break inside a paragraph stays a line break, so pages typed as plain text keep their shape.
export function parseInline(text: string, autolink = true): Inline[] {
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

    if (character === '[') {
      const match = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(text.slice(index));
      if (match && isSafeLink(match[2]!)) {
        flush();
        // The label never contains a second link.
        result.push({ type: 'link', href: match[2]!, children: parseInline(match[1]!, false) });
        index += match[0].length;
        continue;
      }
    }

    literal += character;
    index += 1;
  }
  flush();
  return result;
}
