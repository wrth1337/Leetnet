import type { ReactNode } from 'react';
import { parseMarkdown, type Block, type Inline } from '@/domain/markdown';
import { CodeBlock, InlineCode } from '@/ui/components/copyable-code';
import { ImageViewer, PageImage, type ViewerImage } from '@/ui/components/page-image';
import type { PageImageInfo } from '@/domain/page-images';

// Renders the parsed tree as React elements. Text goes through React's escaping and nothing sets raw HTML,
// so the output is the same on the detail page and in the editor preview.
// `plain` is for a picture nobody can operate, such as the projector view: links are text, code has no copy button and
// images do not open.
// `images` are those of the page shown; a reference to any other image shows that it is not available.
export function Markdown({ source, images = [], plain = false }: {
  source: string; images?: readonly PageImageInfo[]; plain?: boolean;
}) {
  const context: Context = { plain, images: new Map(images.map((image) => [image.id, image])), shown: [] };
  // Fills `shown` with the images in the order of the text.
  const blocks = parseMarkdown(source).map((block, key) => renderBlock(block, key, context));
  const text = <div className="markdown">{blocks}</div>;
  // The large view stands beside the text, so that the styles of the text never reach its dialog.
  return context.shown.length > 0 ? <ImageViewer images={context.shown}>{text}</ImageViewer> : text;
}

type Context = { plain: boolean; images: ReadonlyMap<string, PageImageInfo>; shown: ViewerImage[] };

// Inside a link there is no copy button: a button must not sit in a link. `plain` has neither.
function renderInline(nodes: Inline[], context: Context, inLink = false): ReactNode[] {
  const { plain } = context;
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text': return node.text;
      case 'lineBreak': return <br key={index} />;
      case 'code': return inLink || plain ? <code key={index}>{node.text}</code> : <InlineCode key={index} text={node.text} />;
      case 'strong': return <strong key={index}>{renderInline(node.children, context, inLink)}</strong>;
      case 'emphasis': return <em key={index}>{renderInline(node.children, context, inLink)}</em>;
      case 'link': return plain ? <span key={index}>{renderInline(node.children, context)}</span>
        : <a key={index} href={node.href} rel="noopener noreferrer">{renderInline(node.children, context, true)}</a>;
      case 'image': {
        const info = context.images.get(node.id);
        const image = info && { ...info, src: `/pages/images/${info.id}`, alternative: node.alternative, caption: node.caption };
        const position = image && !plain ? context.shown.push(image) - 1 : null;
        return <PageImage key={index} image={image ?? null} alternative={node.alternative} size={node.size} position={position} />;
      }
    }
  });
}

const headingTags = ['h2', 'h3', 'h4', 'h5', 'h6', 'h6'] as const;

function renderBlock(block: Block, key: number, context: Context): ReactNode {
  const { plain } = context;
  switch (block.type) {
    case 'heading': {
      // The page title is the h1, so "#" becomes h2.
      const Tag = headingTags[block.level - 1]!;
      return <Tag key={key}>{renderInline(block.children, context)}</Tag>;
    }
    case 'paragraph': return <p key={key}>{renderInline(block.children, context)}</p>;
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return <Tag key={key}>{block.items.map((item, index) => <li key={index}>{renderInline(item, context)}</li>)}</Tag>;
    }
    case 'codeBlock': return plain ? <pre key={key}><code>{block.text}</code></pre> : <CodeBlock key={key} text={block.text} />;
  }
}
