import type { ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from '@/domain/markdown';
import { CodeBlock, InlineCode } from '@/ui/components/copyable-code';

// Renders the parsed tree as React elements. Text goes through React's escaping and nothing sets raw HTML,
// so the output is the same on the detail page and in the editor preview.
// `plain` is for a picture nobody can operate, such as the projector view: links are text and code has no copy button.
export function Markdown({ source, plain = false }: { source: string; plain?: boolean }) {
  return <div className="markdown">{parseMarkdown(source).map((block, key) => renderBlock(block, key, plain))}</div>;
}

// Inside a link there is no copy button: a button must not sit in a link. `plain` has neither.
function renderInline(nodes: Inline[], plain: boolean, inLink = false): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text': return node.text;
      case 'lineBreak': return <br key={index} />;
      case 'code': return inLink || plain ? <code key={index}>{node.text}</code> : <InlineCode key={index} text={node.text} />;
      case 'strong': return <strong key={index}>{renderInline(node.children, plain, inLink)}</strong>;
      case 'emphasis': return <em key={index}>{renderInline(node.children, plain, inLink)}</em>;
      case 'link': return plain ? <span key={index}>{renderInline(node.children, plain)}</span>
        : <a key={index} href={node.href} rel="noopener noreferrer">{renderInline(node.children, plain, true)}</a>;
    }
  });
}

const headingTags = ['h2', 'h3', 'h4', 'h5', 'h6', 'h6'] as const;

function renderBlock(block: Block, key: number, plain: boolean): ReactNode {
  switch (block.type) {
    case 'heading': {
      // The page title is the h1, so "#" becomes h2.
      const Tag = headingTags[block.level - 1]!;
      return <Tag key={key}>{renderInline(block.children, plain)}</Tag>;
    }
    case 'paragraph': return <p key={key}>{renderInline(block.children, plain)}</p>;
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return <Tag key={key}>{block.items.map((item, index) => <li key={index}>{renderInline(item, plain)}</li>)}</Tag>;
    }
    case 'codeBlock': return plain ? <pre key={key}><code>{block.text}</code></pre> : <CodeBlock key={key} text={block.text} />;
  }
}
