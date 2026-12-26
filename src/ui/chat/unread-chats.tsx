'use client';

// The unread counters of the signed-in account, shared by the chat list and the sidebar. They are loaded once and then
// kept up to date here: new messages count, reading lowers them. They are loaded again only where the browser cannot
// know the state: changed rights, removed messages, a partial read elsewhere and after a lost connection.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { comparePositions, countMessage, countRead, type ChatUnread, type CountedChat, type ReadPosition } from '@/domain/unread';
import { useFeatures } from '@/ui/features';
import { useRealtimeEvent } from '@/ui/realtime/connection';
import { useLiveData } from '@/ui/realtime/use-live-data';
import type { LiveMessage } from './use-chat-messages';

type Reading = {
  // `unread`: the received messages after `upTo`, if the caller has all of them.
  read: (target: ChatTargetRef, upTo: ReadPosition, unread?: readonly ReadPosition[]) => void;
  // The read report failed: what was lowered for it is asked for again.
  failed: (target: ChatTargetRef) => void;
};

type Change = (chats: CountedChat[]) => CountedChat[] | null;

const UnreadChats = createContext<ChatUnread[]>([]);
const UnreadReading = createContext<Reading>({ read: () => {}, failed: () => {} });

// Messages often arrive in bursts, and a shown one is read right after; what comes this close together is applied
// together, so a counter does not flash up.
const delayMs = 300;

// Needs the live connection around it. Without one, as signed out, there is nothing to count.
export function UnreadChatsProvider({ ownId, children }: { ownId: string; children: ReactNode }) {
  const { data, reload, change } = useLiveData<{ chats: CountedChat[] }>(useFeatures().has('chat') ? '/chat/unread' : null);
  // Up to where this tab knows a chat is read: an older message does not count any more.
  const readTo = useRef(new Map<string, ReadPosition>());
  const waiting = useRef<{ changes: Change[]; reload: boolean }>({ changes: [], reload: false });
  // The delay starts with the first signal and is not extended, so a steady stream cannot hold the counters back.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);

  const schedule = useCallback(() => {
    timer.current ??= setTimeout(() => {
      timer.current = undefined;
      const { changes, reload: again } = waiting.current;
      waiting.current = { changes: [], reload: false };
      for (const next of changes) {
        change((shown) => {
          const chats = next(shown.chats);
          return chats === shown.chats ? shown : chats && { chats };
        });
      }
      if (again) void reload();
    }, delayMs);
  }, [change, reload]);

  const read = useCallback<Reading['read']>((target, { createdAt, id }, unread) => {
    const key = chatAddress(target);
    const known = readTo.current.get(key);
    // The same position may still tell something new: other messages after it, or that it is saved now.
    if (known && comparePositions({ createdAt, id }, known) < 0) return;
    readTo.current.set(key, { createdAt, id });
    waiting.current.changes.push((chats) => countRead(chats, target, { createdAt, id }, unread));
    schedule();
  }, [schedule]);

  useRealtimeEvent(['chat:message'], (payload) => {
    const { chat, message, participantIds } = payload as LiveMessage;
    if (message.sender.id === ownId) return;
    // Direct messages name both participants; the other one is the partner.
    const target: ChatTargetRef = chat.kind === 'room'
      ? { kind: 'room', id: chat.id } : { kind: 'direct', accountId: participantIds!.find((id) => id !== ownId)! };
    waiting.current.changes.push((chats) => {
      const known = readTo.current.get(chatAddress(target));
      return known && comparePositions(message, known) <= 0 ? chats : countMessage(chats, target, message);
    });
    schedule();
  });
  // Another tab or device of the account has read.
  useRealtimeEvent(['chat:read'], (payload) => {
    const { chat, upTo } = payload as { chat: ChatTargetRef; upTo: ReadPosition };
    read(chat, upTo);
  });
  useRealtimeEvent(['chat:removed', 'chat:rooms', 'features:changed'], () => {
    waiting.current.reload = true;
    schedule();
  });

  // Through the same queue as the changes, so the answer comes after the lowering that is to be taken back.
  const failed = useCallback<Reading['failed']>((target) => {
    readTo.current.delete(chatAddress(target));
    waiting.current.reload = true;
    schedule();
  }, [schedule]);

  const reading = useMemo<Reading>(() => ({ read, failed }), [read, failed]);
  return (
    <UnreadReading value={reading}>
      <UnreadChats value={data?.chats ?? []}>{children}</UnreadChats>
    </UnreadReading>
  );
}

export const useUnreadChats = () => useContext(UnreadChats);
export const useUnreadReading = () => useContext(UnreadReading);
