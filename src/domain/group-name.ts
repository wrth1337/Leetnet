import { characterCount } from './text';

export const maximumGroupNameLength = 80;

export function normalizeGroupName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.trim();
  if (!name || name.includes('\0') || characterCount(name) > maximumGroupNameLength) return null;
  return name;
}
