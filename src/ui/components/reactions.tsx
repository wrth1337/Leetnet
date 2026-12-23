'use client';

import { reactionEmojis, type MessageReaction } from '@/domain/reactions';
import { useTexts } from '@/ui/i18n/language-provider';
import { Tooltip } from './tooltip';

// The six emojis a message can be answered with, as a small bar. An emoji the signed-in account already used is
// pressed, and pressing it again takes the reaction back.
export function ReactionBar({ reactions, ownId, onToggle }: {
  reactions: readonly MessageReaction[];
  ownId: string;
  onToggle: (emoji: MessageReaction['emoji']) => void;
}) {
  const texts = useTexts().chat.reactions;
  return (
    <div className="reaction-bar" role="group" aria-label={texts.bar}>
      {reactionEmojis.map((emoji) => {
        const used = reactions.some((reaction) => reaction.emoji === emoji && reaction.accounts.some((account) => account.id === ownId));
        return (
          <button key={emoji} type="button" className="reaction-bar-button" aria-pressed={used}
            aria-label={used ? texts.remove(emoji) : texts.add(emoji)} onClick={() => onToggle(emoji)}>
            <span aria-hidden="true">{emoji}</span>
          </button>
        );
      })}
    </div>
  );
}

// The reactions below a message: one chip per emoji with its count, the tooltip names the people. The signed-in
// account's own reactions are highlighted, and a chip toggles the reaction like the bar does.
export function ReactionChips({ reactions, ownId, onToggle }: {
  reactions: readonly MessageReaction[];
  ownId: string;
  onToggle: (emoji: MessageReaction['emoji']) => void;
}) {
  const texts = useTexts().chat.reactions;
  if (reactions.length === 0) return null;
  return (
    <ul className="reaction-chips" aria-label={texts.group}>
      {reactions.map(({ emoji, accounts }) => {
        const own = accounts.some((account) => account.id === ownId);
        const names = accounts.map((account) => account.id === ownId ? `${account.nickname} (${texts.you})` : account.nickname).join(', ');
        // "👍 2: Tina, Paul"
        const label = `${emoji} ${accounts.length}: ${names}`;
        return (
          <li key={emoji}>
            <Tooltip label={names}>
              <button type="button" className="reaction-chip" data-own={own || undefined} aria-pressed={own}
                aria-label={label} onClick={() => onToggle(emoji)}>
                <span aria-hidden="true">{emoji}</span>
                <span className="reaction-chip-count" aria-hidden="true">{accounts.length}</span>
              </button>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}
