'use client';

import { entryName, entryTarget, previewText, type ChatListEntry } from '@/domain/chat-list';
import { chatAddress } from '@/domain/chat-targets';
import { ChatEntry } from '@/ui/chat/chat-entry';
import { useNow } from '@/ui/components/use-now';
import { useLanguage } from '@/ui/i18n/language-provider';
import { RoomIcon } from '@/ui/icons';

// The rows of the chat list, as loaded with the page.
export function UnreadChatList({ chats, ownId, labelledBy }: {
  chats: { entry: ChatListEntry; count: number }[];
  ownId: string;
  labelledBy: string;
}) {
  const now = useNow();
  const language = useLanguage();
  return (
    <ul className="chat-entries home-chats" aria-labelledby={labelledBy}>
      {chats.map(({ entry, count }) => (
        <ChatEntry
          key={chatAddress(entryTarget(entry))}
          address={chatAddress(entryTarget(entry))}
          name={entryName(entry)}
          avatar={entry.kind === 'room' ? <RoomIcon /> : entry.partner.initials}
          avatarId={entry.kind === 'room' ? undefined : entry.partner.id}
          preview={previewText(language, entry, ownId)}
          removed={entry.lastMessage?.body === null}
          time={entry.lastMessage?.createdAt}
          now={now}
          unread={count}
        />
      ))}
    </ul>
  );
}
