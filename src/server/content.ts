import 'server-only';
import { excerptOf } from '@/domain/excerpt';

// Building blocks shared by pages and announcements: both use the same editor, preview and id space (migration V011).
export type ContentResult = 'forbidden' | 'invalid' | 'not-found' | { id: string };
export type ContentForEditor = { id: string; title: string; body: string };
export type ContentSummary = { id: string; title: string; excerpt: string; authorName: string; createdAt: Date };
export type ContentDetail = Omit<ContentSummary, 'excerpt'> & { body: string };

// Lists carry a short plain-text preview instead of the whole text.
export function withExcerpts<Row extends { body: string }>(rows: Row[]) {
  return rows.map(({ body, ...row }) => ({ ...row, excerpt: excerptOf(body) }));
}
