'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { ChatListEntry } from '@/domain/chat-list';
import { useChatList } from './use-chat-list';

// The chat list is shown in the left column and decides the star in the head of the open conversation.
const ChatList = createContext<ReturnType<typeof useChatList> | null>(null);

export function ChatListProvider({ chats, ownId, children }: { chats: ChatListEntry[]; ownId: string; children: ReactNode }) {
  return <ChatList.Provider value={useChatList(chats, ownId)}>{children}</ChatList.Provider>;
}

export function useChats() {
  const value = useContext(ChatList);
  if (!value) throw new Error('useChats needs a ChatListProvider.');
  return value;
}
