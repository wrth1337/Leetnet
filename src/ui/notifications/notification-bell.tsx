'use client';

import { usePathname } from 'next/navigation';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  badgeLabel, entryKey, invitationTitle, mentionTitle, notificationAddress, readEntryRefOf, resultTitle, tabTitleCount, type NotificationEntry,
} from '@/domain/notifications';
import { unreadLabel } from '@/domain/unread';
import { formatDay, formatExactTime, formatRelativeTime } from '@/domain/time-format';
import { EmptyState } from '@/ui/components/empty-state';
import { Notice } from '@/ui/components/notice';
import { Skeleton } from '@/ui/components/skeleton';
import { useDisclosure } from '@/ui/components/use-disclosure';
import { useNow } from '@/ui/components/use-now';
import { BellIcon, CheckAllIcon } from '@/ui/icons';
import { EntryPicture, previewText } from './entry-parts';
import { useUnreadChats } from '@/ui/chat/unread-chats';
import { useTabSignals } from './tab-signals';
import { useNotifications } from './use-notifications';
import { AppLink } from '@/ui/components/app-link';
import { useLanguage, useTexts } from '@/ui/i18n/language-provider';

function Entry({ entry, unread, now, onOpen }: {
  entry: NotificationEntry;
  unread: boolean;
  now: Date;
  onOpen: () => void;
}) {
  const language = useLanguage();
  const texts = useTexts().notifications;
  const time = new Date(entry.createdAt);
  return (
    <li>
      <AppLink
        className="notification-entry"
        data-key={entryKey(entry)}
        data-unread={unread || undefined}
        href={notificationAddress(entry)}
        onClick={onOpen}
      >
        <EntryPicture entry={entry} />
        <span className="notification-text">
          <span className="notification-title">
            {entry.kind === 'announcement' ? texts.announcement(entry.title)
              : entry.kind === 'invitation' ? invitationTitle(language, entry)
              : entry.kind === 'result' ? resultTitle(language, entry)
              : entry.kind === 'mention' ? mentionTitle(language, entry)
              : entry.count > 1
                ? <>{entry.partner.nickname}<span className="notification-count"> · {texts.newMessages(unreadLabel(entry.count))}</span></>
                : texts.newMessageFrom(entry.partner.nickname)}
          </span>
          <span className="notification-preview">{previewText(language, entry)}</span>
        </span>
        <time className="notification-time" dateTime={entry.createdAt} title={formatExactTime(language, time)}>
          {formatRelativeTime(language, time.getTime(), now.getTime()) ?? formatDay(language, time)}
        </time>
        {unread && <span className="notification-dot" aria-hidden="true" />}
        {unread && <span className="visually-hidden">{texts.unreadMark}</span>}
      </AppLink>
    </li>
  );
}

// The bell next to the LAN name and its panel.
// It opens and closes like the user menu. `onOpen` lets the sidebar close its narrow layer.
export function NotificationBell({ onOpen }: { onOpen?: () => void }) {
  const texts = useTexts().notifications;
  const { open, setOpen, button, container, rootProps } = useDisclosure<HTMLElement>(onOpen);
  const { notifications, failed, reload, markRead } = useNotifications();
  const [readFailed, setReadFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const newHeadingId = useId();
  const earlierHeadingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const focusedKey = useRef<string | null>(null);
  const now = useNow();
  const pathname = usePathname();
  const count = notifications?.fresh.length ?? 0;
  // Without the bell there is no chat either, so the title has nothing to count then.
  useTabSignals(tabTitleCount(useUnreadChats().length, notifications?.fresh ?? []), count > 0);

  // An entry that moves to another section is a new element; the focus follows it.
  useLayoutEffect(() => {
    const key = focusedKey.current;
    if (!open || !key || document.activeElement !== document.body) return;
    const moved = container.current?.querySelector<HTMLElement>(`[data-key="${key}"]`);
    (moved ?? heading.current)?.focus();
  }, [notifications, open, container]);

  async function readAll() {
    setReadFailed(false);
    setReading(true);
    const saved = await markRead(notifications!.fresh.map(readEntryRefOf));
    setReading(false);
    if (saved) heading.current?.focus();
    else setReadFailed(true);
  }

  function section(id: string, title: string, entries: NotificationEntry[], unread: boolean) {
    if (entries.length === 0) return null;
    return (
      <div className="notification-section">
        <h3 id={id}>{title}</h3>
        <ul aria-labelledby={id}>
          {entries.map((entry) => (
            <Entry
              key={entryKey(entry)}
              entry={entry}
              unread={unread}
              now={now}
              onOpen={() => {
                // The opened page reads it: an announcement at once, a conversation as far as it is scrolled to.
                // Only what is already open does not open again.
                if (unread && pathname === notificationAddress(entry)) {
                  void markRead([readEntryRefOf(entry)]);
                }
                setOpen(false);
              }}
            />
          ))}
        </ul>
      </div>
    );
  }

  let content;
  if (failed) {
    content = (
      <EmptyState
        kind="error"
        compact
        action={<button type="button" className="button button-sm" onClick={() => void reload()}>{texts.retry}</button>}
      >
        {texts.loadFailed}
      </EmptyState>
    );
  } else if (!notifications) {
    content = <Skeleton />;
  } else if (notifications.fresh.length === 0 && notifications.earlier.length === 0) {
    content = <EmptyState kind="done" title={texts.allRead}>{texts.allReadHint}</EmptyState>;
  } else {
    content = (
      <>
        {section(newHeadingId, texts.fresh, notifications.fresh, true)}
        {section(earlierHeadingId, texts.earlier, notifications.earlier, false)}
      </>
    );
  }

  return (
    <div className="notification-bell" {...rootProps}>
      <button
        ref={button}
        type="button"
        className="button button-ghost button-sm icon-button notification-bell-button"
        aria-label={count > 0 ? texts.titleNew(count) : texts.title}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setReadFailed(false);
          setOpen(!open);
        }}
      >
        <BellIcon />
        {count > 0 && <span className="notification-badge" aria-hidden="true">{badgeLabel(count)}</span>}
      </button>
      <section
        ref={container}
        id={panelId}
        className="notification-panel"
        aria-labelledby={headingId}
        hidden={!open}
        onFocus={(event) => { focusedKey.current = (event.target as HTMLElement).dataset.key ?? null; }}
      >
        <header className="notification-panel-head">
          <h2 id={headingId} ref={heading} tabIndex={-1}>{texts.title}</h2>
          {count > 0 && (
            <button type="button" className="button button-ghost button-sm" aria-disabled={reading || undefined} onClick={() => { if (!reading) void readAll(); }}>
              <CheckAllIcon />
              {texts.readAll}
            </button>
          )}
        </header>
        {readFailed && <Notice kind="error">{texts.readFailed}</Notice>}
        <div className="notification-list">{content}</div>
      </section>
    </div>
  );
}
