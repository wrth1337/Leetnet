import { ChatBackLink } from '@/ui/chat/chat-back-link';
import { ChatConnectionStatus } from '@/ui/chat/chat-connection-status';
import { EmptyState } from '@/ui/components/empty-state';

// Unknown chats and chats without access look the same.
export function ChatUnavailable({ message = 'Diesen Chat gibt es nicht oder du hast keinen Zugriff.' }: { message?: string }) {
  return (
    <section className="chat-conversation" aria-label="Gespräch">
      <div className="chat-conversation-head">
        <ChatBackLink />
        <div className="chat-conversation-meta"><ChatConnectionStatus /></div>
      </div>
      <EmptyState kind="forbidden" role="status">{message}</EmptyState>
    </section>
  );
}
