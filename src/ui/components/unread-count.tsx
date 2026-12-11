'use client';

import { unreadLabel } from '@/domain/unread';
import { useTexts } from '@/ui/i18n/language-provider';

// The number of unread messages of a chat. `accent` for direct chats, `neutral` for rooms, `text` for the sum
// at a navigation entry. Nothing unread shows nothing.
export function UnreadCount({ count, tone }: { count: number; tone: 'accent' | 'neutral' | 'text' }) {
  const texts = useTexts();
  if (count === 0) return null;
  return (
    <span className={`unread-count unread-count-${tone}`}>
      <span aria-hidden="true">{unreadLabel(count)}</span>
      <span className="visually-hidden">{texts.chat.unread(unreadLabel(count))}</span>
    </span>
  );
}
