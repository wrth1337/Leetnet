'use client';

// Reading a conversation: a received message counts as read once the conversation is visible in the foreground
// and has been scrolled to it. The counters follow at once; the server moves the read position and tells the other
// tabs and devices of the account.
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { compareMessages, type ChatMessage } from '@/domain/chat-messages';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { readingChangesBell } from '@/domain/notifications';
import { postRead, useNotifications } from '@/ui/notifications/use-notifications';
import { useRealtime } from '@/ui/realtime/connection';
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
  const reported = useRef<ChatMessage | null>(null);
  const sending = useRef(false);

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

  const check = useCallback(function checkAgain() {
    if (paused.current || !log.current) return;
    const seen = newestSeen(log.current, current.current, ownId);
    if (!seen || (furthest.current && compareMessages(seen, furthest.current) < 0)) return;
    furthest.current = seen;
    count(false);
    // One request at a time; what is seen meanwhile follows with the next one.
    const before = reported.current;
    if (sending.current || (before && compareMessages(seen, before) <= 0)) return;
    sending.current = true;
    const { socket: connection } = latest.current;
    void postRead([{ kind: 'message', messageId: seen.id }], connection?.id).then((saved) => {
      sending.current = false;
      // The counter is lowered already, so ask for the real one, and for the bell: the server may have saved and only
      // the answer got lost. The next scroll or message tries again.
      if (!saved) {
        const { unread: counters, bell: { reload }, target: chat } = latest.current;
        counters.failed(chat);
        return void reload();
      }
      reported.current = seen;
      // Counters loaded before the read position was saved may have raised it again.
      count(true);
      const mentioned = current.current.some((message) => message.mentions.some(({ id }) => id === ownId)
        && compareMessages(message, seen) <= 0 && (!before || compareMessages(message, before) > 0));
      // The server does not signal this tab's own reading.
      const { bell: { notifications, reload }, target: chat } = latest.current;
      if (readingChangesBell(notifications, chat, mentioned)) void reload();
      checkAgain();
    });
  }, [log, ownId, count]);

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
