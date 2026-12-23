'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Avatar } from '@/ui/components/avatar';
import { UnreadCount } from '@/ui/components/unread-count';
import { formatChatListTime, formatExactTime } from '@/domain/time-format';
import { AppLink } from '@/ui/components/app-link';
import { useLanguage } from '@/ui/i18n/language-provider';

// One chat in the list. Switching chats keeps the page and its live connection.
export function ChatEntry({ address, name, avatar, avatarId, preview, removed, time, now, isDefault, unread, star }: {
  address: string;
  name: string;
  avatar: ReactNode;
  // The account behind a direct chat; rooms have none.
  avatarId?: string;
  preview: string;
  removed: boolean;
  // Of the last message; a chat without one shows no time.
  time: string | undefined;
  now: Date;
  isDefault?: boolean;
  // The number of unread messages.
  unread: number;
  // Its own button next to the link; the home page has none.
  star?: ReactNode;
}) {
  const language = useLanguage();
  const pathname = usePathname();
  // /chat shows the default room without redirecting.
  const current = pathname === address || (isDefault === true && pathname === '/chat');
  return (
    <li className="chat-list-item">
      <AppLink
        className="chat-entry"
        href={address}
        aria-current={current ? 'page' : undefined}
        data-kind={avatarId ? 'direct' : 'room'}
        data-unread={unread > 0 ? (avatarId ? 'direct' : 'room') : undefined}
      >
        <Avatar id={avatarId} presence>{avatar}</Avatar>
        <span className="chat-entry-text">
          <span className="chat-entry-line">
            <span className="chat-entry-name">{name}</span>
            {time && (
              // Server and browser may spell the exact time differently.
              <time className="chat-entry-time" dateTime={time} title={formatExactTime(language, new Date(time))} suppressHydrationWarning>
                {formatChatListTime(language, new Date(time), now)}
              </time>
            )}
          </span>
          <span className="chat-entry-line">
            <span className={`chat-entry-preview${removed ? ' chat-entry-removed' : ''}`}>{preview}</span>
            <UnreadCount count={unread} tone={avatarId ? 'accent' : 'neutral'} />
          </span>
        </span>
      </AppLink>
      {star}
    </li>
  );
}
