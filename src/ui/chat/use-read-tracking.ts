'use client';

// Reading a conversation: a received message counts as read once the conversation is visible in the foreground
// and has been scrolled to it. The server moves the read position and tells all tabs and devices of the account.
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { compareMessages, type ChatMessage } from '@/domain/chat-messages';
import { postRead } from '@/ui/notifications/use-notifications';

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
  log: RefObject<HTMLElement | null>, messages: readonly ChatMessage[], ownId: string, gap: boolean,
) {
  const current = useRef(messages);
  const paused = useRef(gap);
  const reported = useRef<ChatMessage | null>(null);
  const sending = useRef(false);

  const check = useCallback(function checkAgain() {
    // One request at a time; what is seen meanwhile follows with the next one.
    if (paused.current || sending.current || !log.current) return;
    const seen = newestSeen(log.current, current.current, ownId);
    if (!seen || (reported.current && compareMessages(seen, reported.current) <= 0)) return;
    sending.current = true;
    void postRead([{ kind: 'message', messageId: seen.id }]).then((saved) => {
      sending.current = false;
      // After a failure the next scroll or message tries again.
      if (!saved) return;
      reported.current = seen;
      checkAgain();
    });
  }, [log, ownId]);

  useEffect(() => {
    current.current = messages;
    paused.current = gap;
    check();
  }, [messages, gap, check]);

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
