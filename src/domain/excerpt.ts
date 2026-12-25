// The preview text of a page or announcement: what its Markdown says, as plain text, shortened between words.
// Whole blocks are parsed before the text is shortened, so no formatting syntax can be cut in half.
// Parsing stops after the block that fills the preview.
import { parseBlocks, type Block, type Inline } from './markdown';
import { characterCount } from './text';

export const excerptLength = 200;

const ellipsis = '…';

function inlineText(nodes: Inline[]): string {
  return nodes.map((node) => {
    switch (node.type) {
      case 'text':
      case 'code': return node.text;
      case 'lineBreak': return ' ';
      case 'image': return node.alternative;
      default: return inlineText(node.children);
    }
  }).join('');
}

function blockText(block: Block): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph': return inlineText(block.children);
    case 'list': return block.items.map(inlineText).join(' ');
    case 'codeBlock': return block.text;
  }
}

// At most `maximumLength` characters of the text, followed by "…" if anything was left out.
export function excerptOf(source: string, maximumLength = excerptLength): string {
  let text = '';
  for (const block of parseBlocks(source)) {
    text = `${text} ${blockText(block)}`.replace(/\s+/g, ' ').trim();
    if (characterCount(text) > maximumLength) break;
  }
  if (characterCount(text) <= maximumLength) return text;

  const characters = Array.from(text);
  // One character more than fits shows whether the limit falls exactly between two words.
  const window = characters.slice(0, maximumLength + 1).join('');
  const lastSpace = window.lastIndexOf(' ');
  // A single word longer than the whole preview is cut inside.
  const head = lastSpace > 0 ? window.slice(0, lastSpace) : characters.slice(0, maximumLength).join('');
  return `${head.replace(/[ ,;:.–—-]+$/, '') || head}${ellipsis}`;
}
