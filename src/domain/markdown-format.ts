export type FormatKind = 'bold' | 'italic' | 'code' | 'link' | 'heading' | 'list';
export type Edit = { text: string; selectionStart: number; selectionEnd: number };

// Applies a toolbar action to the selected text and returns the new text and selection.
export function applyFormat(text: string, start: number, end: number, kind: FormatKind): Edit {
  const selected = text.slice(start, end);
  const replace = (insert: string, from: number, to: number): Edit => ({
    text: text.slice(0, start) + insert + text.slice(end),
    selectionStart: start + from,
    selectionEnd: start + to,
  });

  if (kind === 'bold' || kind === 'italic' || kind === 'code') {
    const marker = kind === 'bold' ? '**' : kind === 'italic' ? '*' : '`';
    const content = selected || (kind === 'code' ? 'Code' : 'Text');
    return replace(`${marker}${content}${marker}`, marker.length, marker.length + content.length);
  }
  if (kind === 'link') {
    const label = selected || 'Linktext';
    const address = 'https://';
    // The address is selected so it can be typed over directly.
    return replace(`[${label}](${address})`, label.length + 3, label.length + 3 + address.length);
  }

  // Block formats act on whole lines: from the start of the first selected line to the end of the last.
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEndIndex = text.indexOf('\n', end);
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const prefix = kind === 'heading' ? '## ' : '- ';
  const changed = lines.map((line) => (line.startsWith(prefix) ? line : prefix + line)).join('\n');
  return {
    text: text.slice(0, lineStart) + changed + text.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + changed.length,
  };
}

// The line breaks that set a block apart from the text around the selection it replaces, as Markdown needs them.
export function blockPadding(text: string, start: number, end: number): { before: string; after: string } {
  const head = text.slice(0, start);
  const tail = text.slice(end);
  return {
    before: head === '' || head.endsWith('\n\n') ? '' : head.endsWith('\n') ? '\n' : '\n\n',
    after: tail === '' || tail.startsWith('\n\n') ? '' : tail.startsWith('\n') ? '\n' : '\n\n',
  };
}
