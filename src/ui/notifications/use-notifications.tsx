'use client';

// The notifications of the signed-in account, shared by the bell and the toasts, and reading them.
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { ChatTargetRef } from '@/domain/chat-targets';
import { readBatchLimit, readingChangesBell, type NotificationFeed, type ReadEntryRef } from '@/domain/notifications';
import { usePart } from '@/ui/features';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';

// Marks entries as read; false if that failed. `keepalive` lets the request finish while the page changes.
// `connection`: the live connection of a tab that follows its own reading and is not signalled.
export async function postRead(entries: readonly ReadEntryRef[], connection?: string): Promise<boolean> {
  try {
    for (let from = 0; from < entries.length; from += readBatchLimit) {
      const response = await fetch('/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: entries.slice(from, from + readBatchLimit), connection }),
        keepalive: true,
      });
      if (!response.ok) return false;
      // Left unread, the answer keeps the request open.
      await response.arrayBuffer();
    }
    return true;
  } catch {
    return false;
  }
}

const isDirectMessage = (payload: unknown) => (payload as { chat?: { kind?: string } } | undefined)?.chat?.kind === 'direct';

type State = {
  notifications: NotificationFeed | null;
  // Only without any entries to show: later failures keep what was loaded.
  failed: boolean;
  reload: () => Promise<void>;
  markRead: (entries: readonly ReadEntryRef[]) => Promise<boolean>;
};

const NotificationsContext = createContext<State>({
  notifications: null, failed: false, reload: async () => {}, markRead: async () => false,
});

// Loaded from the server again on every signal that they may have changed, and after navigating.
// Needs the live connection around it.
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { data: notifications, failed, reload, busy } = useLiveData<NotificationFeed>(usePart('notifications') ? '/notifications' : null);
  useRealtimeEvent(['notifications:changed', 'chat:rooms', 'features:changed'], () => void reload());
  // Another tab of the account has read: that only matters if the bell lists something of that chat, or if an
  // answer on its way may still list it.
  useRealtimeEvent(['chat:read'], (payload) => {
    const { chat } = payload as { chat: ChatTargetRef };
    if (busy() || readingChangesBell(notifications, chat, false)) void reload();
  });
  // Room messages never show in the bell.
  useRealtimeEvent(['chat:message'], (payload) => {
    if (isDirectMessage(payload)) void reload();
  });

  // An invitation expires with the registration deadline without any signal.
  useEffect(() => {
    const expiresIn = notifications?.expiresInMs;
    // A deadline that has passed would fire at once, after every answer again.
    if (expiresIn == null || expiresIn <= 0) return;
    // A longer delay than a timer holds would fire at once.
    const timer = setTimeout(() => void reload(), Math.min(expiresIn + 500, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [notifications, reload]);

  const pathname = usePathname();
  const loadedFor = useRef(pathname);
  useEffect(() => {
    if (loadedFor.current === pathname) return;
    loadedFor.current = pathname;
    void reload();
  }, [pathname, reload]);

  const markRead = useCallback(async (entries: readonly ReadEntryRef[]) => {
    const saved = await postRead(entries);
    await reload();
    return saved;
  }, [reload]);

  return (
    <NotificationsContext value={{ notifications, failed: failed && !notifications, reload, markRead }}>
      {children}
    </NotificationsContext>
  );
}

export const useNotifications = () => useContext(NotificationsContext);
