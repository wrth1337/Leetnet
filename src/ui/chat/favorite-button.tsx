'use client';

import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { IconButton } from '@/ui/components/button';
import { StarIcon } from '@/ui/icons';

export const favoriteFailed = 'Der Favorit konnte nicht gespeichert werden.';

// The star of a chat, in the list and in the conversation head.
export function FavoriteButton({ target, favorite, onToggle }: {
  target: ChatTargetRef; favorite: boolean; onToggle: () => void;
}) {
  return (
    <span className="chat-star">
      <IconButton
        variant="ghost" size="sm" label={favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
        aria-pressed={favorite} data-favorite={chatAddress(target)} onClick={onToggle}
      >
        <StarIcon />
      </IconButton>
    </span>
  );
}
