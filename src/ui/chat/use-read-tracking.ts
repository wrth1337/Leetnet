'use client';

// Reading a conversation: a received message counts as read once the conversation is visible in the foreground
// and has been scrolled to it. The counters follow at once; the server moves the read position and tells the other
// tabs and devices of the account.
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { compareMessages, type ChatMessage } from '@/domain/chat-messages';
import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { readingChangesBell } from '@/domain/notifications';
import { useNotifications } from '@/ui/notifications/use-notifications';
import { useRealtime } from '@/ui/realtime/connection';
import { readReporter } from './read-reporter';
import { useUnreadReading } from './unread-chats';

// The newest received message whose end is in view or above it; null while the log is not shown.
function newestSeen(log: HTMLElement, messages: readonly ChatMessage[], ownId: string): ChatMessage | null {
  // A hidden column, like the conversation behind the list on narrow screens, has no height.
  if (log.clientHeight === 0 || document.visibilityState !== 'visible') return null;
  const received = new Map(messages.filter((message) => message.sender.id !== ownId).map((message) => [message.id, message]));
  const end = log.getBoundingClientRect().bottom + 1;
  const items = log.querySelectorAll<HTMLElement>('[data-message-id]');
  for (let index = items.length - 1; index >= 0; index--) {
    const message = received.get(items[index]!.dataset.messageId!);
    if (message && items[index]!.getBoundingClientRect().bottom <= end) return message;
  }
  return null;
}

// Call after the effects that scroll the log, so the first check sees the position the conversation opened at.
// `gap`: messages before the shown ones may still be missing, and reading must not move past them.
export function useReadTracking(
  log: RefObject<HTMLElement | null>, messages: readonly ChatMessage[], ownId: string, gap: boolean, target: ChatTargetRef,
) {
  const { socket } = useRealtime();
  const unread = useUnreadReading();
  const bell = useNotifications();
  // What the callbacks below need as it is now.
  const latest = useRef({ target, socket, unread, bell });
  useEffect(() => { latest.current = { target, socket, unread, bell }; });
  const current = useRef(messages);
  const paused = useRef(gap);
  const furthest = useRef<ChatMessage | null>(null);
  // What the counters were last told.
  const counted = useRef('');
  // What the server has saved, and what was handed to the reporter.
  const reported = useRef<ChatMessage | null>(null);
  const queued = useRef<ChatMessage | null>(null);

  // Lowers the counter of this chat to what was received after the furthest seen message.
  const count = useCallback((repeat: boolean) => {
    const seen = furthest.current;
    if (!seen || paused.current) return;
    const after = current.current.filter((message) =>
      message.sender.id !== ownId && message.body !== null && compareMessages(message, seen) > 0);
    const state = `${seen.id}:${after.length}:${after.at(-1)?.id}`;
    if (!repeat && state === counted.current) return;
    counted.current = state;
    latest.current.unread.read(latest.current.target, seen, after);
  }, [ownId]);

  // The server has answered the report that named `seen`.
  const settle = useCallback((seen: ChatMessage, saved: boolean) => {
    // The counter is lowered already, so ask for the real one, and for the bell: the server may have saved and only
    // the answer got lost. The next scroll or message tries again.
    if (!saved) {
      queued.current = reported.current;
      const { unread: counters, bell: { reload }, target: chat } = latest.current;
      counters.failed(chat);
      return void reload();
    }
    const before = reported.current;
    reported.current = seen;
    // Counters loaded before the read position was saved may have raised it again.
    count(true);
    const mentioned = current.current.some((message) => message.mentions.some(({ id }) => id === ownId)
      && compareMessages(message, seen) <= 0 && (!before || compareMessages(message, before) > 0));
    // The server does not signal this tab's own reading.
    const { bell: { notifications, reload }, target: chat } = latest.current;
    if (readingChangesBell(notifications, chat, mentioned)) void reload();
  }, [ownId, count]);

  const check = useCallback(() => {
    if (paused.current || !log.current) return;
    const seen = newestSeen(log.current, current.current, ownId);
    if (!seen || (furthest.current && compareMessages(seen, furthest.current) < 0)) return;
    furthest.current = seen;
    count(false);
    if (queued.current && compareMessages(seen, queued.current) <= 0) return;
    queued.current = seen;
    const { socket: connection, target: chat } = latest.current;
    readReporter.report(chatAddress(chat), { messageId: seen.id, connection: connection?.id, settled: (saved) => settle(seen, saved) });
  }, [log, ownId, count, settle]);

  useEffect(() => {
    current.current = messages;
    paused.current = gap;
    // Also while nothing is in view, as in a hidden tab: a new message belongs to what is after the seen one.
    count(false);
    check();
  }, [messages, gap, count, check]);

  // Scrolling, coming back to the tab, and a log that gets or changes its size.
  useEffect(() => {
    const element = log.current;
    if (!element) return;
    const observer = new ResizeObserver(check);
    observer.observe(element);
    element.addEventListener('scroll', check, { passive: true });
    document.addEventListener('visibilitychange', check);
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [log, check]);
}
