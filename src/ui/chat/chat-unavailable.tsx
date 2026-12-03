import { ChatBackLink } from '@/ui/chat/chat-back-link';
import { Notice } from '@/ui/components/notice';

// Unknown chats and chats without access look the same.
export function ChatUnavailable({ message = 'Diesen Chat gibt es nicht oder du hast keinen Zugriff.' }: { message?: string }) {
  return (
    <section className="chat-conversation" aria-label="Gespräch">
      <div className="chat-conversation-head"><ChatBackLink /></div>
      <Notice kind="info" className="chat-notice">{message}</Notice>
    </section>
  );
}
