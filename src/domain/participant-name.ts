import { characterCount } from './text';

export const maximumPersonNameLength = 80;

export function normalizePersonName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!name || name.includes('\0') || characterCount(name) > maximumPersonNameLength) return null;
  return name;
}
