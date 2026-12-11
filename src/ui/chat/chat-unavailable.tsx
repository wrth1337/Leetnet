'use client';

import { useTexts } from '@/ui/i18n/language-provider';
import { ChatBackLink } from '@/ui/chat/chat-back-link';
import { ChatConnectionStatus } from '@/ui/chat/chat-connection-status';
import { EmptyState } from '@/ui/components/empty-state';

// Unknown chats and chats without access look the same.
export function ChatUnavailable({ message }: { message?: string }) {
  const texts = useTexts().chat;
  return (
    <section className="chat-conversation" aria-label={texts.conversation.label}>
      <div className="chat-conversation-head">
        <ChatBackLink />
        <div className="chat-conversation-meta"><ChatConnectionStatus /></div>
      </div>
      <EmptyState kind="forbidden" role="status">{message ?? texts.unavailable.noAccess}</EmptyState>
    </section>
  );
}
