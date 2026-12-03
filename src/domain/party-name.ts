import { characterCount } from './text';

export const maximumPartyNameLength = 120;

export function normalizePartyName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!name || name.includes('\0') || characterCount(name) > maximumPartyNameLength) return null;
  return name;
}

// Shown wherever the stored name cannot be read.
export const unavailablePartyName = 'LAN-Name nicht verfügbar';
