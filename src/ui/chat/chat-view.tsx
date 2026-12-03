import type { ReactNode } from 'react';
import type { ChatListEntry } from '@/domain/chat-list';
import { ChatConnectionProvider } from '@/ui/chat/chat-connection';
import { ChatListProvider } from '@/ui/chat/chat-list-context';
import { ChatSidebar } from '@/ui/chat/chat-sidebar';

// The chat area: the chat list on the left, the open conversation (`children`) on the right.
// Both columns scroll on their own; on narrow screens only one of them is shown (see skins/base/chat.css).
export function ChatView({ chats, ownId, children }: {
  chats: ChatListEntry[];
  ownId: string;
  children: ReactNode;
}) {
  return (
    <main className="chat" id="start" tabIndex={-1} aria-labelledby="chat-title">
      {/* Every narrow view shows only one column, so the page heading sits above both. */}
      <h1 id="chat-title" className="visually-hidden">Chat</h1>
      <ChatConnectionProvider>
        <ChatListProvider chats={chats} ownId={ownId}>
          <ChatSidebar ownId={ownId} />
          {children}
        </ChatListProvider>
      </ChatConnectionProvider>
    </main>
  );
}
