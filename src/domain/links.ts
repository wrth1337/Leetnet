// Which parts of a plain text are web addresses. Chat messages, comments and Markdown share this rule.
export type TextSegment = { text: string; href?: string };

// Punctuation and quotation marks (German and English) that end a sentence or enclose the address.
const trailingPunctuation = /[.,;:!?…'‘’‚“”„«»‹›]$/;
const openingBrackets: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

// A closing bracket belongs to the address only if the address opened it.
function trimAddress(address: string): string {
  for (;;) {
    const last = address.slice(-1);
    const opening = openingBrackets[last];
    const unmatched = opening !== undefined && address.split(last).length > address.split(opening).length;
    if (!unmatched && !trailingPunctuation.test(address)) return address;
    address = address.slice(0, -1);
  }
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
