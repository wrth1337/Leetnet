import { characterCount, cleanText } from './text';

// Pages and announcements share the editor and the rules for title and text.
export type ContentKind = 'page' | 'announcement';

export const maximumTitleLength = 120;
export const maximumBodyLength = 20_000;

export function normalizeContentInput(title: unknown, body: unknown): { title: string; body: string } | null {
  if (typeof title !== 'string' || typeof body !== 'string') return null;
  const result = { title: title.trim(), body: cleanText(body) };
  if (!result.title || characterCount(result.title) > maximumTitleLength) return null;
  if (!result.body || characterCount(result.body) > maximumBodyLength) return null;
  if (result.title.includes('\0') || result.body.includes('\0')) return null;
  return result;
}
