// Comments are plain text, only code is marked as in Markdown: a fenced block or backticks within one line.
export type CommentPart = { type: 'text' | 'code' | 'codeBlock'; text: string };

const fence = /^```/;

export function splitCommentCode(body: string): CommentPart[] {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const parts: CommentPart[] = [];
  let text = '';
  const flush = () => {
    if (text) parts.push({ type: 'text', text });
    text = '';
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (fence.test(line)) {
      // The line breaks around a block belong to the block, which stands on its own anyway.
      text = text.replace(/\n$/, '');
      flush();
      const code: string[] = [];
      for (index += 1; index < lines.length && !fence.test(lines[index]!); index += 1) code.push(lines[index]!);
      parts.push({ type: 'codeBlock', text: code.join('\n') });
      continue;
    }
    // Splitting at backticks: every second piece is code if a closing backtick follows it.
    const pieces = line.split('`');
    let open = pieces[0]!;
    for (let piece = 1; piece < pieces.length; piece += 1) {
      const content = pieces[piece]!;
      if (content !== '' && piece + 1 < pieces.length) {
        text += open;
        flush();
        parts.push({ type: 'code', text: content });
        piece += 1;
        open = pieces[piece]!;
      } else {
        open += `\`${content}`;
      }
    }
    text += open;
    if (index + 1 < lines.length && !fence.test(lines[index + 1]!)) text += '\n';
  }
  flush();
  return parts;
}
