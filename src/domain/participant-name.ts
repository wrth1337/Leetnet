import { normalizeNameText } from './names';
import { characterCount } from './text';

export const maximumPersonNameLength = 80;

export function normalizePersonName(input: unknown): string | null {
  const name = normalizeNameText(input);
  return name === null || characterCount(name) > maximumPersonNameLength ? null : name;
}
