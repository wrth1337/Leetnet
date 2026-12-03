'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { applyMessage, entryTarget, findEntry, mergeChatList, setFavoriteEntry, type ChatListEntry } from '@/domain/chat-list';
import { chatAddress, type ChatTargetRef } from '@/domain/chat-targets';
import { useChatConnection } from './chat-connection';
import type { LiveMessage } from './use-chat-messages';

// The entries of the chat list. A live message moves its chat up; a chat that is not listed yet,
// like a new conversation, is loaded from the server, as is the list after a favorite or a room changed.
export function useChatList(initial: ChatListEntry[], ownId: string) {
  const { socket } = useChatConnection();
  const [chats, setChats] = useState(initial);
  // Updated right away, so two messages in a row build on each other.
  const current = useRef(initial);
  const show = useCallback((next: ChatListEntry[]) => {
    current.current = next;
    setChats(next);
  }, []);

  // false: not saved, and the list is unchanged.
  const setFavorite = useCallback(async (target: ChatTargetRef, favorite: boolean) => {
    try {
      const response = await fetch(`${chatAddress(target)}/favorite`, { method: favorite ? 'PUT' : 'DELETE' });
      if (!response.ok) throw new Error(`Favorite request failed with ${response.status}.`);
    } catch (error) {
      console.error('Could not save the favorite:', error);
      return false;
    }
    // Shown without waiting for the live connection.
    show(setFavoriteEntry(current.current, target, favorite));
    return true;
  }, [show]);

  useEffect(() => {
    if (!socket) return;
    let latest = 0;
    let cancelled = false;
    // A room that appeared after connecting is joined, or its live messages would not arrive.
    const join = async (rooms: ChatTargetRef[]) => {
      if (!socket.connected || rooms.length === 0) return;
      try {
        await Promise.all(rooms.map((room) => socket.timeout(10_000).emitWithAck('chat:join', room)));
        // Messages sent before the join are only in the database.
        if (!cancelled) await reload();
      } catch (error) {
        console.error('Could not join a new room:', error);
      }
    };
    const reload = async (): Promise<void> => {
      const request = ++latest;
      try {
        const response = await fetch('/chat/list', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Chat list request failed with ${response.status}.`);
        const data = await response.json() as { chats: ChatListEntry[] };
        // An older answer must not replace a newer one.
        if (cancelled || request !== latest) return;
        const added = data.chats.filter((entry) => entry.kind === 'room' && !findEntry(current.current, entryTarget(entry)));
        show(mergeChatList(current.current, data.chats));
        void join(added.map(entryTarget));
      } catch (error) {
        // The shown list stays; the next message or connection tries again.
        console.error('Could not reload the chat list:', error);
      }
    };
    const receive = ({ chat, message, participantIds }: LiveMessage) => {
      // Direct messages name both participants; the other one is the partner.
      const partnerId = participantIds?.find((id) => id !== ownId);
      if (chat.kind === 'direct' && !partnerId) return;
      const next = applyMessage(current.current,
        chat.kind === 'direct' ? { kind: 'direct', accountId: partnerId! } : { kind: 'room', id: chat.id }, message);
      if (next) show(next);
      else void reload();
    };
    socket.on('chat:message', receive);
    socket.on('chat:favorites', reload);
    socket.on('chat:rooms', reload);
    // The preview may show the removed message.
    socket.on('chat:removed', reload);
    // Messages sent while the connection was not up are only in the database.
    socket.on('connect', reload);
    void reload();
    return () => {
      cancelled = true;
      socket.off('chat:message', receive);
      socket.off('chat:favorites', reload);
      socket.off('chat:rooms', reload);
      socket.off('chat:removed', reload);
      socket.off('connect', reload);
    };
  }, [socket, ownId, show]);

  return { chats, setFavorite };
}
