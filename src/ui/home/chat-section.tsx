import type { ChatListEntry } from '@/domain/chat-list';
import { ButtonLink } from '@/ui/components/button';
import { EmptyState } from '@/ui/components/empty-state';
import { ForwardIcon } from '@/ui/icons';
import { HomeSection } from './home-section';
import { UnreadChatList } from './unread-chat-list';

// `chats` null: loading failed.
export function ChatSection({ chats, ownId }: { chats: { entry: ChatListEntry; count: number }[] | null; ownId: string }) {
  return (
    <HomeSection id="home-chats" title="Ungelesene Chats"
      actions={<ButtonLink variant="ghost" size="sm" href="/chat">Alle Chats<ForwardIcon /></ButtonLink>}
      failure={chats ? null : 'Die ungelesenen Chats konnten nicht geladen werden.'}>
      {chats?.length === 0 && <EmptyState kind="done" compact title="Alles gelesen">Neue Nachrichten erscheinen hier.</EmptyState>}
      {chats && chats.length > 0 && <UnreadChatList chats={chats} ownId={ownId} labelledBy="home-chats" />}
    </HomeSection>
  );
}
