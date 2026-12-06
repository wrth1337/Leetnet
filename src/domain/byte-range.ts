// The HTTP Range header of a download. Only one span is served; anything else is answered with the whole file,
// as RFC 9110 allows.

export type ByteRange = { start: number; end: number };

// null: send the whole file. 'unsatisfiable': the span lies outside the file (416).
export function parseByteRange(header: string | null | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match) return null;
  const [, first, last] = match;
  // "-n" asks for the last n bytes.
  if (!first) {
    if (!last) return null;
    const length = Number(last);
    return length === 0 || size === 0 ? 'unsatisfiable' : { start: Math.max(size - length, 0), end: size - 1 };
  }
  const start = Number(first);
  if (last && Number(last) < start) return null;
  if (start >= size) return 'unsatisfiable';
  return { start, end: last ? Math.min(Number(last), size - 1) : size - 1 };
}
