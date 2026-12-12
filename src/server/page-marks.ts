// The mark of the next page of a keyset list: the sort position of its last row, as one opaque string. What the parts
// mean and which values they may have is checked by the list that made it.
export const encodePageMark = (parts: readonly string[]) => Buffer.from(JSON.stringify(parts)).toString('base64url');

// The `count` parts of a mark, or null when the text is not such a mark.
export function decodePageMark(text: string, count: 2): [string, string] | null;
export function decodePageMark(text: string, count: 5): [string, string, string, string, string] | null;
export function decodePageMark(text: string, count: number): string[] | null {
  try {
    const parts: unknown = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    return Array.isArray(parts) && parts.length === count && parts.every((part) => typeof part === 'string') ? parts as string[] : null;
  } catch {
    return null;
  }
}
