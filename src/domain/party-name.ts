import { characterCount } from './text.ts';

export const maximumPartyNameLength = 120;

export function normalizePartyName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!name || name.includes('\0') || characterCount(name) > maximumPartyNameLength) return null;
  return name;
}

