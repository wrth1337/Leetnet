// Shared answers of the chat's history routes.
import { answer, failure } from '@/app/route-http';
import type { HistoryCursor, listMessages } from '@/server/chat/messages';

export const noSuchChat = 'Diesen Chat gibt es nicht oder du hast keinen Zugriff.';

// `before` pages back, `since` catches up after a lost connection; both at once is not a valid request.
export function readCursor(search: URLSearchParams): HistoryCursor | 'invalid-cursor' {
  const before = search.get('before');
  const since = search.get('since');
  if (before !== null && since !== null) return 'invalid-cursor';
  return before !== null ? { before } : since !== null ? { since } : null;
}

export function answerHistory(result: Awaited<ReturnType<typeof listMessages>> | 'invalid-cursor') {
  if (result === 'not-found') return failure(404, noSuchChat);
  if (result === 'invalid-cursor') return failure(400, 'Ungültige Anfrage.');
  return answer(result);
}
