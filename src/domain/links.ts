// Which parts of a plain text are web addresses. Chat messages, comments and Markdown share this rule.
export type TextSegment = { text: string; href?: string };

// Punctuation and quotation marks (German and English) that end a sentence or enclose the address.
const trailingPunctuation = /[.,;:!?…'‘’‚“”„«»‹›]$/;
const openingBrackets: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

// A closing bracket belongs to the address only if the address opened it.
// The brackets are counted once, so a long tail of them is trimmed in one pass.
function trimAddress(address: string): string {
  const unmatched = new Map(Object.entries(openingBrackets).map(([closing, opening]) =>
    [closing, address.split(closing).length - address.split(opening).length]));
  let end = address.length;
  for (; end > 0; end -= 1) {
    const last = address[end - 1]!;
    const surplus = unmatched.get(last) ?? 0;
    if (surplus > 0) unmatched.set(last, surplus - 1);
    else if (!trailingPunctuation.test(last)) break;
  }
  return address.slice(0, end);
}

// Only http and https become links; everything else stays plain text.
export function splitLinks(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let end = 0;
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"]+/gi)) {
    const address = trimAddress(match[0]);
    if (!URL.canParse(address)) continue;
    if (match.index > end) segments.push({ text: text.slice(end, match.index) });
    segments.push({ text: address, href: address });
    end = match.index + address.length;
  }
  if (end < text.length) segments.push({ text: text.slice(end) });
  return segments;
}
