'use client';

// The unread counters of the signed-in account, shared by the chat list and the sidebar. Reading in any tab or on
// any device is signalled, so all of them follow.
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { ChatUnread } from '@/domain/unread';
import { useFeatures } from '@/ui/features';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';

const UnreadChats = createContext<ChatUnread[]>([]);

// Messages often arrive in bursts; the signals of this long share one request.
const reloadDelayMs = 300;

// Needs the live connection around it. Without one, as signed out, there is nothing to count.
export function UnreadChatsProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useLiveData<{ chats: ChatUnread[] }>(useFeatures().has('chat') ? '/chat/unread' : null);
  // New and removed messages, changed rights and a moved read position.
  // The delay starts with the first signal and is not extended, so a steady stream cannot hold the counters back.
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => {
    clearTimeout(pending.current);
    pending.current = undefined;
  }, []);
  useRealtimeEvent(['chat:message', 'chat:removed', 'chat:rooms', 'notifications:changed', 'features:changed'], () => {
    pending.current ??= setTimeout(() => {
      pending.current = undefined;
      void reload();
    }, reloadDelayMs);
  });
  return <UnreadChats value={data?.chats ?? []}>{children}</UnreadChats>;
}

export const useUnreadChats = () => useContext(UnreadChats);
