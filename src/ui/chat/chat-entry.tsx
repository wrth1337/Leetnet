'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { formatChatListTime, formatExactTime } from '@/domain/time-format';

// One chat in the list. Switching chats keeps the page and its live connection.
export function ChatEntry({ address, name, avatar, preview, removed, time, now, isDefault, star }: {
  address: string;
  name: string;
  avatar: ReactNode;
  preview: string;
  removed: boolean;
  // Of the last message; a chat without one shows no time.
  time: string | undefined;
  now: Date;
  isDefault?: boolean;
  // Its own button next to the link.
  star: ReactNode;
}) {
  const pathname = usePathname();
  // /chat shows the default room without redirecting.
  const current = pathname === address || (isDefault === true && pathname === '/chat');
  return (
    <li className="chat-list-item">
      <Link className="chat-entry" href={address} aria-current={current ? 'page' : undefined}>
        <span className="avatar avatar-small" aria-hidden="true">{avatar}</span>
        <span className="chat-entry-text">
          <span className="chat-entry-line">
            <span className="chat-entry-name">{name}</span>
            {time && (
              // Server and browser may spell the exact time differently.
              <time className="chat-entry-time" dateTime={time} title={formatExactTime(new Date(time))} suppressHydrationWarning>
                {formatChatListTime(new Date(time), now)}
              </time>
            )}
          </span>
          <span className={`chat-entry-preview${removed ? ' chat-entry-removed' : ''}`}>{preview}</span>
        </span>
      </Link>
      {star}
    </li>
  );
}
