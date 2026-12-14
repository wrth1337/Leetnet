import type { ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from '@/domain/markdown';
import { CodeBlock, InlineCode } from '@/ui/components/copyable-code';

// Renders the parsed tree as React elements. Text goes through React's escaping and nothing sets raw HTML,
// so the output is the same on the detail page and in the editor preview.
export function Markdown({ source }: { source: string }) {
  return <div className="markdown">{parseMarkdown(source).map(renderBlock)}</div>;
}

// Inside a link there is no copy button: a button must not sit in a link.
function renderInline(nodes: Inline[], inLink = false): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text': return node.text;
      case 'lineBreak': return <br key={index} />;
      case 'code': return inLink ? <code key={index}>{node.text}</code> : <InlineCode key={index} text={node.text} />;
      case 'strong': return <strong key={index}>{renderInline(node.children, inLink)}</strong>;
      case 'emphasis': return <em key={index}>{renderInline(node.children, inLink)}</em>;
      case 'link': return <a key={index} href={node.href} rel="noopener noreferrer">{renderInline(node.children, true)}</a>;
    }
  });
}

const headingTags = ['h2', 'h3', 'h4', 'h5', 'h6', 'h6'] as const;

function renderBlock(block: Block, key: number): ReactNode {
  switch (block.type) {
    case 'heading': {
      // The page title is the h1, so "#" becomes h2.
      const Tag = headingTags[block.level - 1]!;
      return <Tag key={key}>{renderInline(block.children)}</Tag>;
    }
    case 'paragraph': return <p key={key}>{renderInline(block.children)}</p>;
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return <Tag key={key}>{block.items.map((item, index) => <li key={index}>{renderInline(item)}</li>)}</Tag>;
    }
    case 'codeBlock': return <CodeBlock key={key} text={block.text} />;
  }
}
