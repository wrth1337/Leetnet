'use client';

import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { IconButton } from '@/ui/components/button';
import { useTexts } from '@/ui/i18n/language-provider';
import { StarIcon } from '@/ui/icons';

// The star of a chat, in the list and in the conversation head.
export function FavoriteButton({ target, favorite, onToggle }: {
  target: ChatTargetRef; favorite: boolean; onToggle: () => void;
}) {
  const texts = useTexts().chat.favorite;
  return (
    <span className="chat-star">
      <IconButton
        variant="ghost" size="sm" label={favorite ? texts.remove : texts.add}
        aria-pressed={favorite} data-favorite={chatAddress(target)} onClick={onToggle}
      >
        <StarIcon />
      </IconButton>
    </span>
  );
}
