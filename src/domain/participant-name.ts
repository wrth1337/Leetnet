import { characterCount } from './text';

export const maximumPersonNameLength = 80;

export function normalizePersonName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  // One line of text: no line breaks, tabs or other control characters.
  if (!name || /\p{Cc}/u.test(name) || characterCount(name) > maximumPersonNameLength) return null;
  return name;
}
